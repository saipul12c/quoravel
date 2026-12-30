import asyncio

import pytest

from qae_task_queue import LeaseLostError, SQLiteTaskQueue
from qae_worker import QAEWorker, WorkerConfigurationError, WorkerStats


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


@pytest.mark.asyncio
async def test_worker_stats_record_claim_and_completion(queue):
    await queue.enqueue(task_id="stats-ok", goal_id="g", payload={})
    worker = QAEWorker(queue, worker_id="stats-worker", handler=_result)
    assert worker.stats == WorkerStats()
    assert await worker.process_one()
    assert worker.stats.claimed == 1
    assert worker.stats.completed == 1
    assert worker.stats.handler_failures == 0


@pytest.mark.asyncio
async def test_worker_stats_record_handler_failure(queue):
    await queue.enqueue(task_id="stats-fail", goal_id="g", payload={}, max_attempts=1)
    async def fail(task):
        raise RuntimeError("expected failure")
    worker = QAEWorker(queue, worker_id="stats-worker", handler=fail)
    assert await worker.process_one()
    assert worker.stats.claimed == 1
    assert worker.stats.completed == 0
    assert worker.stats.handler_failures == 1


@pytest.mark.asyncio
async def test_worker_stats_record_heartbeat_success(queue):
    await queue.enqueue(task_id="stats-heartbeat", goal_id="g", payload={})
    heartbeat_seen = asyncio.Event()
    original = queue.heartbeat
    async def observed_heartbeat(**kwargs):
        result = await original(**kwargs)
        heartbeat_seen.set()
        return result
    queue.heartbeat = observed_heartbeat
    async def slow(task):
        await heartbeat_seen.wait()
        return {"ok": True}
    worker = QAEWorker(
        queue, worker_id="stats-worker", handler=slow,
        lease_seconds=1.0, heartbeat_interval=0.02,
    )
    assert await worker.process_one()
    assert worker.stats.heartbeat_successes >= 1
    assert worker.stats.heartbeat_errors == 0


@pytest.mark.asyncio
async def test_worker_stats_record_lease_loss(queue, monkeypatch):
    await queue.enqueue(task_id="stats-lease-loss", goal_id="g", payload={})
    cancelled = asyncio.Event()
    async def blocked(task):
        try:
            await asyncio.Event().wait()
        except asyncio.CancelledError:
            cancelled.set()
            raise
    async def lose_lease(**kwargs):
        raise LeaseLostError("lease was fenced")
    monkeypatch.setattr(queue, "heartbeat", lose_lease)
    worker = QAEWorker(
        queue, worker_id="stats-worker", handler=blocked,
        lease_seconds=1.0, heartbeat_interval=0.02,
    )
    with pytest.raises(LeaseLostError):
        await worker.process_one()
    assert cancelled.is_set()
    assert worker.stats.claimed == 1
    assert worker.stats.lease_losses == 1
    assert worker.stats.heartbeat_errors == 0


@pytest.mark.asyncio
async def test_worker_stats_record_unexpected_heartbeat_error(queue, monkeypatch):
    await queue.enqueue(task_id="stats-heartbeat-error", goal_id="g", payload={})
    cancelled = asyncio.Event()
    async def blocked(task):
        try:
            await asyncio.Event().wait()
        except asyncio.CancelledError:
            cancelled.set()
            raise
    async def heartbeat_error(**kwargs):
        raise OSError("sqlite unavailable")
    monkeypatch.setattr(queue, "heartbeat", heartbeat_error)
    worker = QAEWorker(
        queue, worker_id="stats-worker", handler=blocked,
        lease_seconds=1.0, heartbeat_interval=0.02,
    )
    with pytest.raises(OSError, match="sqlite unavailable"):
        await worker.process_one()
    assert cancelled.is_set()
    assert worker.stats.heartbeat_errors == 1
    assert worker.stats.lease_losses == 0


@pytest.mark.asyncio
async def test_worker_cannot_serve_again_after_shutdown(queue):
    worker = QAEWorker(queue, worker_id="single-use", handler=_result)
    await worker.serve(asyncio.Event())
    with pytest.raises(WorkerConfigurationError, match="single-use"):
        await worker.serve()


@pytest.mark.asyncio
async def test_worker_stop_before_serve_rejects_start(queue):
    worker = QAEWorker(queue, worker_id="stopped-first", handler=_result)
    worker.stop()
    with pytest.raises(WorkerConfigurationError, match="single-use"):
        await worker.serve()


@pytest.mark.asyncio
async def test_external_cancellation_is_not_masked_by_heartbeat_failure(queue, monkeypatch):
    await queue.enqueue(task_id="cancel-race", goal_id="g", payload={})
    heartbeat_failed = asyncio.Event()
    handler_cancelled = asyncio.Event()

    async def broken_heartbeat(**kwargs):
        heartbeat_failed.set()
        raise OSError("heartbeat failed")

    async def cancellation_resistant_handler(task):
        try:
            await asyncio.Event().wait()
        except asyncio.CancelledError:
            handler_cancelled.set()
            await asyncio.Event().wait()

    monkeypatch.setattr(queue, "heartbeat", broken_heartbeat)
    worker = QAEWorker(
        queue, worker_id="cancel-race-worker",
        handler=cancellation_resistant_handler,
        lease_seconds=1.0, heartbeat_interval=0.01,
    )
    processing = asyncio.create_task(worker.process_one())
    await asyncio.wait_for(handler_cancelled.wait(), timeout=1)
    await asyncio.wait_for(heartbeat_failed.wait(), timeout=1)
    processing.cancel()
    with pytest.raises(asyncio.CancelledError):
        await processing


@pytest.mark.parametrize("value", [float("nan"), float("inf"), float("-inf")])
def test_worker_rejects_non_finite_poll_interval(queue, value):
    with pytest.raises(WorkerConfigurationError):
        QAEWorker(queue, worker_id="w", handler=_result, poll_interval=value)


@pytest.mark.parametrize("value", [float("nan"), float("inf")])
def test_worker_rejects_non_finite_heartbeat_interval(queue, value):
    with pytest.raises(WorkerConfigurationError):
        QAEWorker(
            queue, worker_id="w", handler=_result,
            lease_seconds=2.0, heartbeat_interval=value,
        )


@pytest.mark.parametrize("value", [float("nan")])
def test_worker_rejects_nan_lease_duration(queue, value):
    with pytest.raises(WorkerConfigurationError):
        QAEWorker(queue, worker_id="w", handler=_result, lease_seconds=value)


@pytest.mark.asyncio
async def test_supervisor_continues_after_one_slot_heartbeat_failure(queue, monkeypatch):
    await queue.enqueue(task_id="first", goal_id="g", payload={})
    await queue.enqueue(task_id="second", goal_id="g", payload={})
    second_completed = asyncio.Event()
    original_heartbeat = queue.heartbeat

    async def fail_first_heartbeat(**kwargs):
        if kwargs["task_id"] == "first":
            raise OSError("temporary heartbeat failure")
        return await original_heartbeat(**kwargs)

    async def handler(task):
        if task.task_id == "first":
            await asyncio.Event().wait()
        second_completed.set()
        return {"task": task.task_id}

    monkeypatch.setattr(queue, "heartbeat", fail_first_heartbeat)
    worker = QAEWorker(
        queue, worker_id="supervisor-recovery", handler=handler,
        concurrency=1, lease_seconds=1.0, heartbeat_interval=0.01,
        poll_interval=0.01,
    )
    serving = asyncio.create_task(worker.serve())
    await asyncio.wait_for(second_completed.wait(), timeout=2)
    worker.stop()
    await asyncio.wait_for(serving, timeout=2)
    assert (await queue.get("second")).status == "completed"
    assert worker.stats.heartbeat_errors == 1
    assert worker.stats.supervisor_errors == 1
