"""Supervised async workers for the durable QAE task queue.

The supervisor owns polling, bounded concurrency, lease heartbeats, lease-loss
cancellation, and graceful draining. Handlers remain explicitly injected.
"""
from __future__ import annotations

import asyncio
import inspect
from collections.abc import Awaitable, Callable, Mapping
from typing import Any

from qae_task_queue import LeaseLostError, QueuedTask, SQLiteTaskQueue

TaskHandler = Callable[[QueuedTask], Awaitable[Mapping[str, object]]]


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
            if value <= 0:
                raise WorkerConfigurationError(f"{name} must be a finite positive number")
        interval = lease_seconds / 3 if heartbeat_interval is None else heartbeat_interval
        if (
            isinstance(interval, bool)
            or not isinstance(interval, (int, float))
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
        # Serialize claims within one supervisor. Task execution remains concurrent;
        # this avoids same-process SQLite schema/claim lock contention on Windows.
        self._claim_lock = asyncio.Lock()

    async def process_one(self) -> bool:
        """Claim and settle one task; return False when no task is currently ready."""
        async with self._claim_lock:
            task = await self.queue.claim(
                worker_id=self.worker_id, lease_seconds=self.lease_seconds
            )
        if task is None:
            return False

        execution = asyncio.create_task(self._invoke(task))
        heartbeat = asyncio.create_task(self._maintain_lease(task, execution))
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
        except asyncio.CancelledError:
            if heartbeat.done():
                heartbeat.result()
            raise
        except Exception as error:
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
        self, task: QueuedTask, execution: asyncio.Task[Any]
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
            except Exception:
                execution.cancel()
                raise

    async def serve(self, stop_event: asyncio.Event | None = None) -> None:
        """Poll with bounded concurrency and drain active tasks on shutdown."""
        if self._serving:
            raise WorkerConfigurationError("worker is already serving")
        self._serving = True
        external_stop = stop_event
        slots: set[asyncio.Task[None]] = set()

        async def slot() -> None:
            while not self._stop.is_set() and not (
                external_stop is not None and external_stop.is_set()
            ):
                processed = await self.process_one()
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
