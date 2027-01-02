import asyncio
import multiprocessing

import pytest

from qae_task_queue import (
    LeaseLostError,
    SQLiteTaskQueue,
    TaskConflictError,
    TaskQueueError,
)


def _claim_in_process(database, worker_id, barrier, results, *, now=100):
    barrier.wait(timeout=10)

    async def claim():
        queue = SQLiteTaskQueue(database)
        return await queue.claim(
            worker_id=worker_id, lease_seconds=1, now=now
        )

    task = asyncio.run(claim())
    results.put(
        None if task is None else (task.task_id, task.lease_token, task.worker_id)
    )


def _claim_and_exit(database, worker_id, results):
    async def claim():
        queue = SQLiteTaskQueue(database)
        return await queue.claim(worker_id=worker_id, lease_seconds=1, now=100)

    task = asyncio.run(claim())
    results.put((task.task_id, task.lease_token))


@pytest.fixture
def queue(tmp_path):
    return SQLiteTaskQueue(
        tmp_path / "queue.sqlite3", retry_base_seconds=2, retry_max_seconds=5
    )


@pytest.mark.asyncio
async def test_enqueue_is_idempotent(queue):
    a = await queue.enqueue(task_id="t", goal_id="g", payload={"v": 1}, now=10)
    b = await queue.enqueue(task_id="t", goal_id="g", payload={"v": 1}, now=20)
    assert a == b


@pytest.mark.asyncio
async def test_enqueue_conflict_rejected(queue):
    await queue.enqueue(task_id="t", goal_id="g", payload={"v": 1})
    with pytest.raises(TaskConflictError):
        await queue.enqueue(task_id="t", goal_id="g", payload={"v": 2})


@pytest.mark.asyncio
async def test_claim_assigns_fenced_lease(queue):
    await queue.enqueue(task_id="t", goal_id="g", payload={}, now=10)
    task = await queue.claim(worker_id="a", lease_seconds=4, now=10)
    assert (task.status, task.attempts, task.lease_expires_at) == ("leased", 1, 14)
    assert task.lease_token


@pytest.mark.asyncio
async def test_empty_queue_returns_none(queue):
    assert await queue.claim(worker_id="a", now=10) is None


@pytest.mark.asyncio
async def test_delayed_task_not_claimed_early(queue):
    await queue.enqueue(task_id="t", goal_id="g", payload={}, available_at=20, now=10)
    assert await queue.claim(worker_id="a", now=19) is None
    assert (await queue.claim(worker_id="a", now=20)).task_id == "t"


@pytest.mark.asyncio
async def test_two_workers_cannot_claim_same_task(queue):
    await queue.enqueue(task_id="t", goal_id="g", payload={}, now=10)
    a, b = await asyncio.gather(
        queue.claim(worker_id="a", now=10), queue.claim(worker_id="b", now=10)
    )
    assert sum(task is not None for task in (a, b)) == 1


@pytest.mark.asyncio
async def test_heartbeat_extends_lease(queue):
    await queue.enqueue(task_id="t", goal_id="g", payload={}, now=10)
    task = await queue.claim(worker_id="a", lease_seconds=2, now=10)
    renewed = await queue.heartbeat(
        task_id="t", worker_id="a", lease_token=task.lease_token,
        lease_seconds=8, now=11,
    )
    assert renewed.lease_expires_at == 19


@pytest.mark.asyncio
async def test_wrong_worker_cannot_heartbeat(queue):
    await queue.enqueue(task_id="t", goal_id="g", payload={}, now=10)
    task = await queue.claim(worker_id="a", now=10)
    with pytest.raises(LeaseLostError):
        await queue.heartbeat(
            task_id="t", worker_id="b", lease_token=task.lease_token, now=11
        )


@pytest.mark.asyncio
async def test_expired_lease_reclaimed_with_new_token(queue):
    await queue.enqueue(task_id="t", goal_id="g", payload={}, now=10)
    old = await queue.claim(worker_id="a", lease_seconds=2, now=10)
    new = await queue.claim(worker_id="b", lease_seconds=2, now=12)
    assert new.worker_id == "b" and new.lease_token != old.lease_token
    assert new.attempts == 2


@pytest.mark.asyncio
async def test_stale_worker_cannot_complete(queue):
    await queue.enqueue(task_id="t", goal_id="g", payload={}, now=10)
    old = await queue.claim(worker_id="a", lease_seconds=1, now=10)
    await queue.claim(worker_id="b", now=11)
    with pytest.raises(LeaseLostError):
        await queue.complete(
            task_id="t", worker_id="a", lease_token=old.lease_token,
            result={"ok": True}, now=12,
        )


@pytest.mark.asyncio
async def test_complete_persists_result(queue):
    await queue.enqueue(task_id="t", goal_id="g", payload={}, now=10)
    task = await queue.claim(worker_id="a", now=10)
    done = await queue.complete(
        task_id="t", worker_id="a", lease_token=task.lease_token,
        result={"answer": 42}, now=11,
    )
    assert done.status == "completed" and done.result == {"answer": 42}


@pytest.mark.asyncio
async def test_failure_uses_exponential_backoff(queue):
    await queue.enqueue(task_id="t", goal_id="g", payload={}, max_attempts=3, now=10)
    one = await queue.claim(worker_id="a", now=10)
    retry = await queue.fail(
        task_id="t", worker_id="a", lease_token=one.lease_token, error="temporary", now=10
    )
    assert retry.available_at == 12
    two = await queue.claim(worker_id="b", now=12)
    retry = await queue.fail(
        task_id="t", worker_id="b", lease_token=two.lease_token, error="again", now=12
    )
    assert retry.available_at == 16


@pytest.mark.asyncio
async def test_max_attempts_goes_to_dead_letter(queue):
    await queue.enqueue(task_id="t", goal_id="g", payload={}, max_attempts=1, now=10)
    task = await queue.claim(worker_id="a", now=10)
    dead = await queue.fail(
        task_id="t", worker_id="a", lease_token=task.lease_token, error="fatal", now=11
    )
    assert dead.status == "dead_letter"
    assert len(await queue.dead_letters()) == 1


@pytest.mark.asyncio
async def test_non_retryable_failure_dead_letters(queue):
    await queue.enqueue(task_id="t", goal_id="g", payload={}, now=10)
    task = await queue.claim(worker_id="a", now=10)
    dead = await queue.fail(
        task_id="t", worker_id="a", lease_token=task.lease_token,
        error="invalid", retry=False, now=11,
    )
    assert dead.status == "dead_letter"


@pytest.mark.asyncio
async def test_expired_final_attempt_dead_letters(queue):
    await queue.enqueue(task_id="t", goal_id="g", payload={}, max_attempts=1, now=10)
    await queue.claim(worker_id="a", lease_seconds=1, now=10)
    assert await queue.claim(worker_id="b", now=11) is None
    assert (await queue.get("t")).status == "dead_letter"


@pytest.mark.asyncio
async def test_dead_letter_can_be_requeued(queue):
    await queue.enqueue(task_id="t", goal_id="g", payload={}, max_attempts=1, now=10)
    task = await queue.claim(worker_id="a", now=10)
    await queue.fail(
        task_id="t", worker_id="a", lease_token=task.lease_token, error="fatal", now=11
    )
    queued = await queue.requeue_dead_letter(task_id="t", now=12)
    assert queued.status == "queued" and queued.attempts == 0


@pytest.mark.asyncio
async def test_requeue_rejects_non_dead_letter(queue):
    await queue.enqueue(task_id="t", goal_id="g", payload={}, now=10)
    with pytest.raises(TaskQueueError):
        await queue.requeue_dead_letter(task_id="t", now=11)


@pytest.mark.asyncio
async def test_queue_persists_across_instances(queue, tmp_path):
    await queue.enqueue(task_id="t", goal_id="g", payload={"saved": True}, now=10)
    other = SQLiteTaskQueue(tmp_path / "queue.sqlite3")
    assert (await other.claim(worker_id="b", now=10)).payload == {"saved": True}


@pytest.mark.asyncio
async def test_expired_lease_fences_heartbeat(queue):
    await queue.enqueue(task_id="t", goal_id="g", payload={}, now=10)
    task = await queue.claim(worker_id="a", lease_seconds=1, now=10)
    with pytest.raises(LeaseLostError):
        await queue.heartbeat(
            task_id="t", worker_id="a", lease_token=task.lease_token, now=11
        )


@pytest.mark.asyncio
async def test_rejects_non_json_payload(queue):
    with pytest.raises((TypeError, ValueError)):
        await queue.enqueue(task_id="t", goal_id="g", payload={"bad": object()})


def test_rejects_in_memory_database():
    with pytest.raises(ValueError):
        SQLiteTaskQueue(":memory:")


@pytest.mark.asyncio
async def test_dead_letter_limit_is_validated(queue):
    with pytest.raises(ValueError):
        await queue.dead_letters(limit=0)



def test_two_processes_cannot_claim_the_same_task(queue, tmp_path):
    asyncio.run(queue.enqueue(task_id="one", goal_id="g", payload={}, now=100))
    context = multiprocessing.get_context("spawn")
    barrier = context.Barrier(2)
    results = context.Queue()
    processes = [
        context.Process(
            target=_claim_in_process,
            args=(str(tmp_path / "queue.sqlite3"), worker, barrier, results),
        )
        for worker in ("worker-a", "worker-b")
    ]
    for process in processes:
        process.start()
    for process in processes:
        process.join(timeout=15)
    assert [process.exitcode for process in processes] == [0, 0]
    claims = [results.get(timeout=5) for _ in processes]
    assert sum(claim is not None for claim in claims) == 1
    stored = asyncio.run(queue.get("one"))
    winner = next(claim for claim in claims if claim is not None)
    assert stored.status == "leased"
    assert (stored.task_id, stored.lease_token, stored.worker_id) == winner


def test_multiple_processes_claim_distinct_tasks(queue, tmp_path):
    for index in range(4):
        asyncio.run(
            queue.enqueue(task_id=f"task-{index}", goal_id="g", payload={}, now=100)
        )
    context = multiprocessing.get_context("spawn")
    barrier = context.Barrier(4)
    results = context.Queue()
    processes = [
        context.Process(
            target=_claim_in_process,
            args=(str(tmp_path / "queue.sqlite3"), f"worker-{index}", barrier, results),
        )
        for index in range(4)
    ]
    for process in processes:
        process.start()
    for process in processes:
        process.join(timeout=15)
    assert [process.exitcode for process in processes] == [0, 0, 0, 0]
    claims = [results.get(timeout=5) for _ in processes]
    assert all(claim is not None for claim in claims)
    assert len({claim[0] for claim in claims}) == 4
    assert len({claim[1] for claim in claims}) == 4


def test_process_crash_lease_recovery_fences_previous_owner(queue, tmp_path):
    asyncio.run(queue.enqueue(task_id="crash-task", goal_id="g", payload={}, now=100))
    context = multiprocessing.get_context("spawn")
    results = context.Queue()
    process = context.Process(
        target=_claim_and_exit,
        args=(str(tmp_path / "queue.sqlite3"), "crashed-worker", results),
    )
    process.start()
    process.join(timeout=15)
    assert process.exitcode == 0
    task_id, stale_token = results.get(timeout=5)

    recovered = asyncio.run(
        queue.claim(worker_id="recovery-worker", lease_seconds=2, now=101)
    )
    assert recovered.task_id == task_id
    assert recovered.worker_id == "recovery-worker"
    assert recovered.lease_token != stale_token
    with pytest.raises(LeaseLostError):
        asyncio.run(
            queue.complete(
                task_id=task_id,
                worker_id="crashed-worker",
                lease_token=stale_token,
                result={"stale": True},
                now=102,
            )
        )
