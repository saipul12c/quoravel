import asyncio

import pytest

from qae_task_queue import LeaseLostError, SQLiteTaskQueue
from qae_worker import QAEWorker, WorkerConfigurationError


@pytest.fixture
def queue(tmp_path):
    return SQLiteTaskQueue(tmp_path / "worker.sqlite3", retry_base_seconds=0.01)


async def _result(task):
    return {"seen": task.task_id}


@pytest.mark.asyncio
async def test_process_one_executes_and_completes(queue):
    await queue.enqueue(task_id="a", goal_id="g", payload={"x": 1})
    worker = QAEWorker(queue, worker_id="w", handler=_result)
    assert await worker.process_one()
    stored = await queue.get("a")
    assert stored.status == "completed" and stored.result == {"seen": "a"}


@pytest.mark.asyncio
async def test_process_one_empty_queue_returns_false(queue):
    worker = QAEWorker(queue, worker_id="w", handler=_result)
    assert not await worker.process_one()


@pytest.mark.asyncio
async def test_handler_exception_is_retried(queue):
    await queue.enqueue(task_id="a", goal_id="g", payload={}, max_attempts=2)
    async def fail(task):
        raise RuntimeError("temporary")
    worker = QAEWorker(queue, worker_id="w", handler=fail)
    assert await worker.process_one()
    assert (await queue.get("a")).status == "queued"


@pytest.mark.asyncio
async def test_handler_non_mapping_result_is_rejected(queue):
    await queue.enqueue(task_id="a", goal_id="g", payload={}, max_attempts=1)
    async def invalid(task):
        return "not-json-object"
    worker = QAEWorker(queue, worker_id="w", handler=invalid)
    await worker.process_one()
    assert (await queue.get("a")).status == "dead_letter"


@pytest.mark.asyncio
async def test_sync_handler_is_rejected_and_dead_lettered(queue):
    await queue.enqueue(task_id="a", goal_id="g", payload={}, max_attempts=1)
    worker = QAEWorker(queue, worker_id="w", handler=lambda task: {"bad": True})
    await worker.process_one()
    assert (await queue.get("a")).status == "dead_letter"


@pytest.mark.asyncio
async def test_heartbeat_keeps_long_handler_leased(queue):
    await queue.enqueue(task_id="a", goal_id="g", payload={})
    started = asyncio.Event()
    async def slow(task):
        started.set()
        await asyncio.sleep(1.3)
        return {"ok": True}
    worker = QAEWorker(
        queue, worker_id="w", handler=slow, lease_seconds=1.0,
        heartbeat_interval=0.1,
    )
    await worker.process_one()
    assert started.is_set()
    assert (await queue.get("a")).status == "completed"


@pytest.mark.asyncio
async def test_lease_loss_cancels_handler(queue, monkeypatch):
    await queue.enqueue(task_id="a", goal_id="g", payload={})
    cancelled = asyncio.Event()
    async def slow(task):
        try:
            await asyncio.sleep(5)
        except asyncio.CancelledError:
            cancelled.set()
            raise
    async def lost(**kwargs):
        raise LeaseLostError("fenced")
    monkeypatch.setattr(queue, "heartbeat", lost)
    worker = QAEWorker(
        queue, worker_id="w", handler=slow, lease_seconds=0.06,
        heartbeat_interval=0.01,
    )
    with pytest.raises(LeaseLostError):
        await worker.process_one()
    assert cancelled.is_set()


@pytest.mark.asyncio
async def test_concurrency_is_bounded(queue):
    for index in range(5):
        await queue.enqueue(task_id=str(index), goal_id="g", payload={})
    active = 0
    peak = 0
    started_count = 0
    lock = asyncio.Lock()
    two_started = asyncio.Event()
    release_handlers = asyncio.Event()
    all_started = asyncio.Event()

    async def handler(task):
        nonlocal active, peak, started_count
        async with lock:
            active += 1
            started_count += 1
            peak = max(peak, active)
            if active >= 2:
                two_started.set()
            if started_count == 5:
                all_started.set()
        try:
            await release_handlers.wait()
            return {"ok": True}
        finally:
            async with lock:
                active -= 1

    worker = QAEWorker(queue, worker_id="w", handler=handler, concurrency=2)
    serving = asyncio.create_task(worker.serve())
    await asyncio.wait_for(two_started.wait(), timeout=10)
    release_handlers.set()
    await asyncio.wait_for(all_started.wait(), timeout=10)
    worker.stop()
    await serving
    assert peak == 2
    statuses = [(await queue.get(str(i))).status for i in range(5)]
    assert statuses == ["completed"] * 5

@pytest.mark.asyncio
async def test_stop_drains_current_task(queue):
    await queue.enqueue(task_id="a", goal_id="g", payload={})
    started = asyncio.Event()
    finished = asyncio.Event()
    async def handler(task):
        started.set()
        await asyncio.sleep(0.03)
        finished.set()
        return {"ok": True}
    worker = QAEWorker(queue, worker_id="w", handler=handler)
    serving = asyncio.create_task(worker.serve())
    await started.wait()
    worker.stop()
    await serving
    assert finished.is_set()
    assert (await queue.get("a")).status == "completed"


@pytest.mark.asyncio
async def test_external_stop_event_is_supported(queue):
    stop = asyncio.Event()
    worker = QAEWorker(queue, worker_id="w", handler=_result, poll_interval=0.01)
    serving = asyncio.create_task(worker.serve(stop))
    stop.set()
    await serving


@pytest.mark.asyncio
async def test_double_serve_is_rejected(queue):
    worker = QAEWorker(queue, worker_id="w", handler=_result)
    gate = asyncio.Event()
    serving = asyncio.create_task(worker.serve(gate))
    await asyncio.sleep(0)
    with pytest.raises(WorkerConfigurationError):
        await worker.serve()
    gate.set()
    await serving


def test_worker_requires_valid_worker_id(queue):
    with pytest.raises(WorkerConfigurationError):
        QAEWorker(queue, worker_id=" ", handler=_result)


def test_worker_requires_callable_handler(queue):
    with pytest.raises(WorkerConfigurationError):
        QAEWorker(queue, worker_id="w", handler=None)


@pytest.mark.parametrize("concurrency", [0, -1, True, 1.5])
def test_worker_rejects_invalid_concurrency(queue, concurrency):
    with pytest.raises(WorkerConfigurationError):
        QAEWorker(queue, worker_id="w", handler=_result, concurrency=concurrency)


@pytest.mark.parametrize("lease", [0, -1, float("inf"), True])
def test_worker_rejects_invalid_lease(queue, lease):
    with pytest.raises(WorkerConfigurationError):
        QAEWorker(queue, worker_id="w", handler=_result, lease_seconds=lease)


@pytest.mark.parametrize("interval", [0, -1, 1.0])
def test_worker_rejects_invalid_heartbeat_interval(queue, interval):
    with pytest.raises(WorkerConfigurationError):
        QAEWorker(
            queue, worker_id="w", handler=_result, lease_seconds=1,
            heartbeat_interval=interval,
        )


def test_worker_rejects_invalid_poll_interval(queue):
    with pytest.raises(WorkerConfigurationError):
        QAEWorker(queue, worker_id="w", handler=_result, poll_interval=0)


@pytest.mark.asyncio
async def test_completed_task_is_not_reexecuted(queue):
    await queue.enqueue(task_id="a", goal_id="g", payload={})
    calls = 0
    async def handler(task):
        nonlocal calls
        calls += 1
        return {"ok": True}
    worker = QAEWorker(queue, worker_id="w", handler=handler)
    await worker.process_one()
    await worker.process_one()
    assert calls == 1


## CI follow-up — Windows worker claim contention (2026-12-27)

- **Failed head:** `454187cc9b9f8d2467311a15b90211bab456e8eb`. Agent Engine run `52126973610` failed on Windows Python 3.11 and 3.12; Linux 3.11–3.13 and Windows 3.13 passed. Repository CI `52126973475` passed 9/9 and staging smoke `52126973493` passed.
- **Findings:** Windows Python 3.11 timed out before observing two active handlers; Windows Python 3.12 observed the short 60ms lease expire under runner load, leaving the task leased. These were timing/SQLite claim-contention weaknesses exposed by the tests, not reasons to relax the concurrency requirement.
- **Runtime hardening:** serialize claim calls within one `QAEWorker` instance using an `asyncio.Lock`. This serializes only queue acquisition; claimed handlers still run concurrently up to the configured limit. Cross-process atomicity remains provided by SQLite transactions and lease tokens.
- **Test hardening:** replace the time-based handler window with an explicit release barrier; wait until all five tasks have entered handlers before graceful stop; retain `peak == 2` and all-five-completed assertions. Increase the heartbeat regression's lease/handler window to tolerate CI scheduling while still requiring heartbeat renewal.
- **Commits:** `133aebb8f7bd09e37f61e9747298a78a8decb606` (worker claim serialization) and `1e91fc1c3fcddf4683f619ceb6c5283f70b3ed1c` (deterministic concurrency/heartbeat tests).
- **Verification gate:** fresh Agent Engine Python matrix, Ruff/benchmark smoke, repository CI, and staging smoke for head `1e91fc1c3fcddf4683f619ceb6c5283f70b3ed1c` are pending. Do not call the worker supervisor verified until all required checks pass.

