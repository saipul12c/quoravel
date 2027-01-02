"""Supervised async workers for the durable QAE task queue.

The supervisor owns polling, bounded concurrency, lease heartbeats, lease-loss
cancellation, and graceful draining. Handlers remain explicitly injected.
"""
from __future__ import annotations

import asyncio
import inspect
import math
from collections.abc import Awaitable, Callable, Mapping
from dataclasses import dataclass
from typing import Any

from qae_task_queue import LeaseLostError, QueuedTask, SQLiteTaskQueue

TaskHandler = Callable[[QueuedTask], Awaitable[Mapping[str, object]]]


@dataclass(frozen=True, slots=True)
class WorkerStats:
    """Point-in-time counters for one worker supervisor instance."""
    claimed: int = 0
    completed: int = 0
    handler_failures: int = 0
    lease_losses: int = 0
    heartbeat_successes: int = 0
    heartbeat_errors: int = 0
    supervisor_errors: int = 0


class WorkerConfigurationError(ValueError):
    """Invalid worker supervisor configuration."""


class QAEWorker:
    """Run queue tasks with bounded concurrency and fenced heartbeat ownership."""

    def __init__(
        self,
        queue: SQLiteTaskQueue,
        *,
        worker_id: str,
        handler: TaskHandler,
        concurrency: int = 1,
        lease_seconds: float = 30.0,
        heartbeat_interval: float | None = None,
        poll_interval: float = 0.25,
    ) -> None:
        if not isinstance(worker_id, str) or not worker_id.strip():
            raise WorkerConfigurationError("worker_id must be non-empty")
        if not callable(handler):
            raise WorkerConfigurationError("handler must be callable")
        if isinstance(concurrency, bool) or not isinstance(concurrency, int) or concurrency < 1:
            raise WorkerConfigurationError("concurrency must be a positive integer")
        for name, value in (
            ("lease_seconds", lease_seconds),
            ("poll_interval", poll_interval),
        ):
            if isinstance(value, bool) or not isinstance(value, (int, float)):
                raise WorkerConfigurationError(f"{name} must be a finite positive number")
            if not math.isfinite(float(value)) or value <= 0:
                raise WorkerConfigurationError(f"{name} must be a finite positive number")
        interval = lease_seconds / 3 if heartbeat_interval is None else heartbeat_interval
        if (
            isinstance(interval, bool)
            or not isinstance(interval, (int, float))
            or not math.isfinite(float(interval))
            or interval <= 0
            or interval >= lease_seconds
        ):
            raise WorkerConfigurationError(
                "heartbeat_interval must be positive and shorter than lease_seconds"
            )
        self.queue = queue
        self.worker_id = worker_id
        self.handler = handler
        self.concurrency = concurrency
        self.lease_seconds = float(lease_seconds)
        self.heartbeat_interval = float(interval)
        self.poll_interval = float(poll_interval)
        self._stop = asyncio.Event()
        self._serving = False
        self._started = False
        # Serialize claims within one supervisor. Task execution remains concurrent;
        # this avoids same-process SQLite schema/claim lock contention on Windows.
        self._claim_lock = asyncio.Lock()
        self._metrics = {
            "claimed": 0, "completed": 0, "handler_failures": 0,
            "lease_losses": 0, "heartbeat_successes": 0, "heartbeat_errors": 0,
            "supervisor_errors": 0,
        }

    @property
    def stats(self) -> WorkerStats:
        """Return an immutable snapshot of local worker counters."""
        return WorkerStats(**self._metrics)

    async def process_one(self) -> bool:
        """Claim and settle one task; return False when no task is currently ready."""
        async with self._claim_lock:
            task = await self.queue.claim(
                worker_id=self.worker_id, lease_seconds=self.lease_seconds
            )
        if task is None:
            return False
        self._metrics["claimed"] += 1

        execution = asyncio.create_task(self._invoke(task))
        heartbeat_errors: list[BaseException] = []
        heartbeat = asyncio.create_task(
            self._maintain_lease(task, execution, heartbeat_errors)
        )
        try:
            result = await execution
            if not isinstance(result, Mapping):
                raise TypeError("worker handler must return a mapping")
            await self.queue.complete(
                task_id=task.task_id,
                worker_id=self.worker_id,
                lease_token=task.lease_token or "",
                result=result,
            )
            self._metrics["completed"] += 1
        except asyncio.CancelledError:
            current = asyncio.current_task()
            externally_cancelled = current is not None and current.cancelling() > 0
            if heartbeat_errors and not externally_cancelled:
                # The heartbeat records its error before cancelling execution, so
                # this is race-free even if the heartbeat task has not finished yet.
                raise heartbeat_errors[0]
            raise
        except Exception as error:
            self._metrics["handler_failures"] += 1
            if not heartbeat.done():
                heartbeat.cancel()
                await asyncio.gather(heartbeat, return_exceptions=True)
            try:
                await self.queue.fail(
                    task_id=task.task_id,
                    worker_id=self.worker_id,
                    lease_token=task.lease_token or "",
                    error=f"{type(error).__name__}: {error}",
                    retry=True,
                )
            except LeaseLostError:
                pass
        finally:
            if not heartbeat.done():
                heartbeat.cancel()
            await asyncio.gather(heartbeat, return_exceptions=True)
        return True

    async def _invoke(self, task: QueuedTask) -> Mapping[str, object]:
        result = self.handler(task)
        if not inspect.isawaitable(result):
            raise TypeError("worker handler must return an awaitable mapping")
        return await result

    async def _maintain_lease(
        self,
        task: QueuedTask,
        execution: asyncio.Task[Any],
        errors: list[BaseException],
    ) -> None:
        while True:
            await asyncio.sleep(self.heartbeat_interval)
            try:
                await self.queue.heartbeat(
                    task_id=task.task_id,
                    worker_id=self.worker_id,
                    lease_token=task.lease_token or "",
                    lease_seconds=self.lease_seconds,
                )
            except LeaseLostError as error:
                self._metrics["lease_losses"] += 1
                errors.append(error)
                execution.cancel()
                raise
            except Exception as error:
                self._metrics["heartbeat_errors"] += 1
                errors.append(error)
                execution.cancel()
                raise
            else:
                self._metrics["heartbeat_successes"] += 1

    async def serve(self, stop_event: asyncio.Event | None = None) -> None:
        """Poll with bounded concurrency and drain active tasks on shutdown."""
        if self._serving:
            raise WorkerConfigurationError("worker is already serving")
        if self._started or self._stop.is_set():
            raise WorkerConfigurationError(
                "worker instances are single-use; create a new worker to serve again"
            )
        self._started = True
        self._serving = True
        external_stop = stop_event
        slots: set[asyncio.Task[None]] = set()

        async def slot() -> None:
            while not self._stop.is_set() and not (
                external_stop is not None and external_stop.is_set()
            ):
                try:
                    processed = await self.process_one()
                except asyncio.CancelledError:
                    raise
                except Exception:
                    # A transient queue/lease failure must not tear down sibling
                    # slots or permanently stop this supervisor instance.
                    self._metrics["supervisor_errors"] += 1
                    processed = False
                if not processed:
                    waiter = external_stop or self._stop
                    try:
                        await asyncio.wait_for(waiter.wait(), timeout=self.poll_interval)
                    except TimeoutError:
                        continue

        try:
            slots = {asyncio.create_task(slot()) for _ in range(self.concurrency)}
            await asyncio.gather(*slots)
        finally:
            self._stop.set()
            for active in slots:
                if not active.done():
                    active.cancel()
            await asyncio.gather(*slots, return_exceptions=True)
            self._serving = False

    def stop(self) -> None:
        """Stop claiming new work; in-flight handlers are allowed to settle."""
        self._stop.set()
