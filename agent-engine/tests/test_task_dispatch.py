import pytest

from qae import AgentResult
from qae_autonomous import (
    AutonomousAgentRuntime,
    ExecutionPlan,
    GoalEvaluation,
    GoalSpec,
    SQLiteRunEnvelopeStore,
)
from qae_step_journal import SQLiteStepExecutionJournal
from qae_task_dispatch import (
    AutonomousGoalTaskHandler,
    AutonomousTaskPayloadError,
    enqueue_autonomous_goal,
)
from qae_task_queue import SQLiteTaskQueue
from qae_worker import QAEWorker


class Planner:
    def __init__(self):
        self.calls = 0

    async def create_plan(self, goal, observations):
        self.calls += 1
        return ExecutionPlan(goal.id, (PlanStep("step", "Do work", "worker"),))


class Executor:
    def __init__(self):
        self.calls = 0

    async def execute(self, goal, step, *, iteration, previous_results):
        self.calls += 1
        return AgentResult("task", step.assigned_to, "finished")


class Evaluator:
    async def evaluate(self, goal, plan, step_results):
        return GoalEvaluation(True, "criteria satisfied")


def make_goal():
    return GoalSpec(
        id="dispatch-goal",
        description="Run a queued autonomous goal",
        success_criteria=("work is complete",),
        timeout_seconds=30,
    )


def make_runtime():
    planner = Planner()
    executor = Executor()
    return AutonomousAgentRuntime(planner, executor, Evaluator()), planner, executor


@pytest.mark.asyncio
async def test_queue_dispatch_runs_goal_and_persists_result(tmp_path):
    queue = SQLiteTaskQueue(tmp_path / "queue.sqlite3")
    store = SQLiteRunEnvelopeStore(tmp_path / "runs.sqlite3")
    journal = SQLiteStepExecutionJournal(tmp_path / "steps.sqlite3")
    runtime, _, executor = make_runtime()
    goal = make_goal()
    await enqueue_autonomous_goal(queue, goal)
    worker = QAEWorker(
        queue, worker_id="agent-worker",
        handler=AutonomousGoalTaskHandler(runtime, store, journal),
    )

    assert await worker.process_one()
    record = await queue.get(goal.id)
    assert record.status == "completed"
    assert record.result["status"] == "completed", record.result
    assert record.result["steps_executed"] == 1
    assert executor.calls == 1


@pytest.mark.asyncio
async def test_terminal_envelope_recovers_after_queue_completion_gap(tmp_path):
    queue = SQLiteTaskQueue(tmp_path / "queue.sqlite3")
    store = SQLiteRunEnvelopeStore(tmp_path / "runs.sqlite3")
    journal = SQLiteStepExecutionJournal(tmp_path / "steps.sqlite3")
    runtime, _, executor = make_runtime()
    goal = make_goal()

    first = await runtime.run(goal, store=store, journal=journal)
    assert first.status == "completed", first.error
    assert executor.calls == 1

    await enqueue_autonomous_goal(queue, goal)
    worker = QAEWorker(
        queue, worker_id="recovery-worker",
        handler=AutonomousGoalTaskHandler(runtime, store, journal),
    )
    await worker.process_one()

    record = await queue.get(goal.id)
    assert record.status == "completed"
    assert record.result["status"] == "completed"
    assert executor.calls == 1


@pytest.mark.asyncio
async def test_ready_envelope_requires_explicit_replay_consent(tmp_path):
    from qae_autonomous import AutonomousCheckpoint, AutonomousRunEnvelope

    queue = SQLiteTaskQueue(tmp_path / "queue.sqlite3")
    store = SQLiteRunEnvelopeStore(tmp_path / "runs.sqlite3")
    journal = SQLiteStepExecutionJournal(tmp_path / "steps.sqlite3")
    runtime, _, executor = make_runtime()
    goal = make_goal()
    checkpoint = AutonomousCheckpoint(
        goal_id=goal.id,
        iteration=1,
        steps_executed=0,
        plan=ExecutionPlan(goal.id, ()),
        evaluation=GoalEvaluation(False, "not complete"),
    )
    await store.save(
        AutonomousRunEnvelope(goal, checkpoint, goal.timeout_seconds, "ready")
    )
    await enqueue_autonomous_goal(queue, goal, allow_replay=False)
    handler = AutonomousGoalTaskHandler(runtime, store, journal)
    task = await queue.claim(worker_id="direct")
    result = await handler(task)

    assert result["status"] == "failed"
    assert "allow_replay=True" in result["error"]
    assert executor.calls == 0


@pytest.mark.asyncio
async def test_queue_identity_mismatch_is_rejected(tmp_path):
    queue = SQLiteTaskQueue(tmp_path / "queue.sqlite3")
    goal = make_goal()
    task = await queue.enqueue(
        task_id="different-id",
        goal_id=goal.id,
        payload={
            "schema_version": 1,
            "goal": {
                "id": goal.id,
                "description": goal.description,
                "success_criteria": list(goal.success_criteria),
                "constraints": list(goal.constraints),
                "context": goal.context,
                "max_iterations": goal.max_iterations,
                "max_steps": goal.max_steps,
                "timeout_seconds": goal.timeout_seconds,
            },
            "allow_replay": False,
        },
    )
    runtime, _, _ = make_runtime()
    handler = AutonomousGoalTaskHandler(
        runtime,
        SQLiteRunEnvelopeStore(tmp_path / "runs.sqlite3"),
        SQLiteStepExecutionJournal(tmp_path / "steps.sqlite3"),
    )
    with pytest.raises(AutonomousTaskPayloadError):
        await handler(task)
