import asyncio
import hashlib
import json

import pytest

from qae import AgentOrchestrator, AgentResult, AgentRuntime, AgentSpec
from qae_autonomous import (
    AutonomousAgentRuntime,
    AutonomousCheckpoint,
    AutonomousError,
    AutonomousRunEnvelope,
    CheckpointConflictError,
    ExecutionPlan,
    GoalEvaluation,
    GoalSpec,
    ModelGoalEvaluator,
    ModelPlanGenerator,
    OrchestratorStepExecutor,
    PlanStep,
    PlanValidationError,
    SQLiteCheckpointStore,
    SQLiteRunEnvelopeStore,
    StepExecutionResult,
    StoredAutonomousRunEnvelope,
)
from qae_step_journal import (
    SQLiteStepExecutionJournal,
    StepJournalConflictError,
)


def goal(**overrides) -> GoalSpec:
    values = {
        "id": "goal-1",
        "description": "Prepare a concise project report",
        "success_criteria": ("Report covers the requested points",),
        "max_iterations": 2,
        "max_steps": 5,
        "timeout_seconds": 2.0,
    }
    values.update(overrides)
    return GoalSpec(**values)


def plan(*steps: PlanStep) -> ExecutionPlan:
    return ExecutionPlan("goal-1", tuple(steps))


class Planner:
    def __init__(self, *plans: ExecutionPlan) -> None:
        self.plans = list(plans)
        self.calls = 0

    async def create_plan(self, current_goal, observations):
        self.calls += 1
        return self.plans.pop(0)


class Evaluator:
    def __init__(self, *evaluations: GoalEvaluation) -> None:
        self.evaluations = list(evaluations)
        self.calls = 0

    async def evaluate(self, current_goal, current_plan, results):
        self.calls += 1
        return self.evaluations.pop(0)


class Executor:
    def __init__(self, failures=()) -> None:
        self.failures = set(failures)
        self.calls = []

    async def execute(self, current_goal, step, *, iteration, previous_results):
        self.calls.append((iteration, step.id))
        if step.id in self.failures:
            raise RuntimeError("simulated step failure")
        return AgentResult(
            task_id=f"{current_goal.id}:{iteration}:{step.id}",
            agent_name=step.assigned_to,
            content=f"done:{step.id}",
        )


class Provider:
    def __init__(self, *responses: str) -> None:
        self.responses = list(responses)
        self.calls = []

    async def complete(self, *, model, system, prompt):
        self.calls.append(model)
        return self.responses.pop(0)


def test_plan_orders_dependencies_and_rejects_invalid_graphs() -> None:
    current = plan(
        PlanStep("final", "Write report", "writer", ("research",)),
        PlanStep("research", "Collect facts", "researcher"),
        PlanStep("format", "Format report", "writer", ("research",)),
    )
    assert [step.id for step in current.topological_steps()] == [
        "research", "final", "format"
    ]
    with pytest.raises(PlanValidationError, match="unknown step"):
        plan(PlanStep("a", "A", "worker", ("missing",)))
    with pytest.raises(PlanValidationError, match="cycle"):
        plan(PlanStep("a", "A", "worker", ("b",)), PlanStep("b", "B", "worker", ("a",)))


@pytest.mark.asyncio
async def test_runtime_executes_multi_step_goal_and_completes() -> None:
    planner = Planner(plan(
        PlanStep("research", "Collect facts", "researcher"),
        PlanStep("write", "Write report", "writer", ("research",)),
    ))
    executor = Executor()
    evaluator = Evaluator(GoalEvaluation(True, "All criteria met"))
    events = []
    runtime = AutonomousAgentRuntime(planner, executor, evaluator, event_sink=events.append)

    result = await runtime.run(goal())

    assert result.status == "completed"
    assert result.steps_executed == 2
    assert [item.step_id for item in result.step_results] == ["research", "write"]
    assert executor.calls == [(1, "research"), (1, "write")]
    assert events[-1].event_type == "run_completed"


@pytest.mark.asyncio
async def test_runtime_replans_after_incomplete_evaluation() -> None:
    planner = Planner(
        plan(PlanStep("draft", "Create a draft", "writer")),
        plan(PlanStep("review", "Review the draft", "reviewer")),
    )
    evaluator = Evaluator(
        GoalEvaluation(False, "Needs review", "Add an independent review"),
        GoalEvaluation(True, "Review completed"),
    )
    result = await AutonomousAgentRuntime(planner, Executor(), evaluator).run(goal())

    assert result.status == "completed"
    assert result.iterations == 2
    assert planner.calls == 2
    assert evaluator.calls == 2
    assert [item.step_id for item in result.step_results] == ["draft", "review"]


@pytest.mark.asyncio
async def test_failed_step_skips_dependents_but_runs_independent_steps() -> None:
    current = plan(
        PlanStep("broken", "Run failing task", "worker"),
        PlanStep("dependent", "Needs broken task", "worker", ("broken",)),
        PlanStep("independent", "Independent task", "worker"),
    )
    executor = Executor(failures={"broken"})
    result = await AutonomousAgentRuntime(
        Planner(current), executor, Evaluator(GoalEvaluation(False, "A task failed"))
    ).run(goal(max_iterations=1))

    assert result.status == "incomplete"
    assert [item.status for item in result.step_results] == [
        "failed", "completed", "skipped"
    ]
    assert executor.calls == [(1, "broken"), (1, "independent")]


@pytest.mark.asyncio
async def test_max_step_budget_stops_before_extra_execution() -> None:
    executor = Executor()
    evaluator = Evaluator(GoalEvaluation(False, "not yet"))
    result = await AutonomousAgentRuntime(
        Planner(plan(
            PlanStep("one", "First task", "worker"),
            PlanStep("two", "Second task", "worker"),
        )),
        executor,
        evaluator,
    ).run(goal(max_steps=1))

    assert result.status == "budget_exhausted"
    assert result.steps_executed == 1
    assert executor.calls == [(1, "one")]
    assert evaluator.calls == 0


@pytest.mark.asyncio
async def test_approval_denial_prevents_execution() -> None:
    executor = Executor()
    runtime = AutonomousAgentRuntime(
        Planner(plan(PlanStep("publish", "Publish report", "publisher"))),
        executor,
        Evaluator(GoalEvaluation(False, "not run")),
        approval=lambda current_goal, step, iteration: False,
    )
    result = await runtime.run(goal())

    assert result.status == "approval_denied"
    assert executor.calls == []


@pytest.mark.asyncio
async def test_pre_cancelled_goal_does_not_call_planner() -> None:
    planner = Planner(plan(PlanStep("one", "Task", "worker")))
    cancellation = asyncio.Event()
    cancellation.set()
    result = await AutonomousAgentRuntime(
        planner, Executor(), Evaluator(GoalEvaluation(True, "done"))
    ).run(goal(), cancel_event=cancellation)

    assert result.status == "cancelled"
    assert planner.calls == 0


@pytest.mark.asyncio
async def test_goal_timeout_returns_budget_exhausted() -> None:
    class SlowPlanner:
        async def create_plan(self, current_goal, observations):
            await asyncio.sleep(0.1)
            return plan(PlanStep("one", "Task", "worker"))

    result = await AutonomousAgentRuntime(
        SlowPlanner(), Executor(), Evaluator(GoalEvaluation(True, "done"))
    ).run(goal(timeout_seconds=0.01))

    assert result.status == "budget_exhausted"
    assert result.steps_executed == 0


@pytest.mark.asyncio
async def test_model_planner_and_evaluator_validate_json_contracts() -> None:
    provider = Provider(
        (
            '{"goal_id":"goal-1","steps":[{"id":"one","description":"Do it",'
            '"assigned_to":"worker","depends_on":[]}]}'
        ),
        '{"completed":true,"reason":"done","feedback":""}',
    )
    planner = ModelPlanGenerator(provider, "local-model", available_agents=("worker",))
    evaluator = ModelGoalEvaluator(provider, "local-model")
    current_goal = goal()
    current_plan = await planner.create_plan(current_goal, ())
    evaluation = await evaluator.evaluate(
        current_goal, current_plan,
        (StepExecutionResult(1, "one", "worker", "completed", "done"),),
    )

    assert current_plan.steps[0].assigned_to == "worker"
    assert evaluation.completed is True
    assert provider.calls == ["local-model", "local-model"]


@pytest.mark.asyncio
async def test_model_planner_rejects_duplicate_json_keys() -> None:
    provider = Provider('{"goal_id":"goal-1","goal_id":"other","steps":[]}')
    with pytest.raises(PlanValidationError, match="unambiguous JSON"):
        await ModelPlanGenerator(provider, "local-model").create_plan(goal(), ())


@pytest.mark.asyncio
async def test_orchestrator_step_executor_reuses_existing_qae_runtime() -> None:
    class FakeModel:
        async def complete(self, *, model, system, prompt):
            return "subtask completed"

    orchestrator = AgentOrchestrator(AgentRuntime(FakeModel(), "local-model"))
    orchestrator.register(AgentSpec("worker", "Worker", "Be precise"))
    result = await OrchestratorStepExecutor(orchestrator).execute(
        goal(), PlanStep("one", "Complete one subtask", "worker"),
        iteration=1, previous_results=(),
    )

    assert result.content == "subtask completed"
    assert result.task_id == "goal-1:1:one"


@pytest.mark.asyncio
async def test_cancellation_interrupts_an_active_planner() -> None:
    started = asyncio.Event()
    was_cancelled = False

    class BlockingPlanner:
        async def create_plan(self, current_goal, observations):
            nonlocal was_cancelled
            started.set()
            try:
                await asyncio.Event().wait()
            except asyncio.CancelledError:
                was_cancelled = True
                raise

    cancellation = asyncio.Event()
    runtime = AutonomousAgentRuntime(
        BlockingPlanner(), Executor(), Evaluator(GoalEvaluation(True, "done"))
    )
    task = asyncio.create_task(runtime.run(goal(), cancel_event=cancellation))
    await started.wait()
    cancellation.set()
    result = await task

    assert result.status == "cancelled"
    assert was_cancelled is True


@pytest.mark.asyncio
async def test_provider_timeout_is_a_failed_step_not_goal_deadline() -> None:
    class TimedOutExecutor:
        async def execute(self, current_goal, step, *, iteration, previous_results):
            raise TimeoutError("provider request timed out")

    evaluator = Evaluator(GoalEvaluation(False, "The step did not complete"))
    result = await AutonomousAgentRuntime(
        Planner(plan(PlanStep("one", "Call model", "worker"))),
        TimedOutExecutor(),
        evaluator,
    ).run(goal(max_iterations=1))

    assert result.status == "incomplete"
    assert result.step_results[0].status == "failed"
    assert "provider request timed out" in (result.step_results[0].error or "")
    assert evaluator.calls == 1

    
@pytest.mark.asyncio
async def test_runtime_stops_after_repeated_identical_step_failures() -> None:
    current = plan(PlanStep("unstable", "Retry a failing task", "worker"))
    planner = Planner(current, current, current)
    evaluator = Evaluator(
        GoalEvaluation(False, "The task still failed"),
        GoalEvaluation(False, "The same task still failed"),
    )
    events = []
    result = await AutonomousAgentRuntime(
        planner, Executor(failures={"unstable"}), evaluator,
        event_sink=events.append,
    ).run(goal(max_iterations=3))

    assert result.status == "failed"
    assert result.iterations == 2
    assert planner.calls == 2
    assert evaluator.calls == 2
    assert "repeated step failure pattern" in (result.error or "")
    assert events[-1].event_type == "repeated_failure_detected"


def test_runtime_validates_repeated_failure_limit() -> None:
    with pytest.raises(ValueError, match="positive integer"):
        AutonomousAgentRuntime(
            Planner(), Executor(), Evaluator(),
            repeated_failure_limit=0,
        )


def test_autonomous_checkpoint_round_trips_versioned_state() -> None:
    checkpoint = AutonomousCheckpoint(
        goal_id="goal-1",
        iteration=2,
        steps_executed=3,
        observations=({"iteration": 1, "feedback": "continue"},),
        plan=plan(PlanStep("draft", "Draft report", "writer")),
        step_results=(
            StepExecutionResult(1, "draft", "writer", "completed", "Draft ready"),
        ),
        evaluation=GoalEvaluation(False, "Needs review", "Add sources"),
    )

    restored = AutonomousCheckpoint.from_json(checkpoint.to_json())

    assert restored == checkpoint
    assert restored.SCHEMA_VERSION == 1


def test_autonomous_checkpoint_rejects_unknown_version_and_duplicate_keys() -> None:
    checkpoint = AutonomousCheckpoint("goal-1", 1, 0)
    payload = checkpoint.to_json().replace('"schema_version": 1', '"schema_version": 99')
    with pytest.raises(PlanValidationError, match="unsupported checkpoint schema"):
        AutonomousCheckpoint.from_json(payload)

    with pytest.raises(PlanValidationError, match="unambiguous JSON"):
        AutonomousCheckpoint.from_json('{"schema_version":1,"schema_version":1}')


def test_autonomous_checkpoint_rejects_inconsistent_failure_state() -> None:
    checkpoint = AutonomousCheckpoint("goal-1", 1, 0)
    payload = checkpoint.to_json().replace(
        '"repeated_failure_count": 0', '"repeated_failure_count": 1'
    )
    with pytest.raises(PlanValidationError, match="failure signature"):
        AutonomousCheckpoint.from_json(payload)



@pytest.mark.asyncio
async def test_sqlite_checkpoint_store_persists_across_store_instances(tmp_path) -> None:
    database = tmp_path / "qae-checkpoints.sqlite3"
    checkpoint = AutonomousCheckpoint(
        goal_id="persisted-goal",
        iteration=2,
        steps_executed=1,
        observations=({"iteration": 1, "feedback": "continue"},),
    )
    first_store = SQLiteCheckpointStore(database)

    revision = await first_store.save(checkpoint)

    assert revision == 1
    restored = await SQLiteCheckpointStore(database).load("persisted-goal")
    assert restored is not None
    assert restored.revision == 1
    assert restored.checkpoint == checkpoint


@pytest.mark.asyncio
async def test_sqlite_checkpoint_store_uses_optimistic_revision_checks(tmp_path) -> None:
    store = SQLiteCheckpointStore(tmp_path / "qae-checkpoints.sqlite3")
    checkpoint = AutonomousCheckpoint("goal-cas", 1, 0)

    assert await store.save(checkpoint, expected_revision=0) == 1
    with pytest.raises(CheckpointConflictError, match="revision conflict"):
        await store.save(checkpoint, expected_revision=0)
    assert await store.save(checkpoint, expected_revision=1) == 2
    with pytest.raises(CheckpointConflictError, match="revision conflict"):
        await store.delete("goal-cas", expected_revision=1)

    assert await store.delete("goal-cas", expected_revision=2) is True
    assert await store.load("goal-cas") is None
    assert await store.delete("goal-cas", expected_revision=0) is False


def test_autonomous_run_envelope_round_trips_goal_and_checkpoint() -> None:
    current_goal = goal(
        timeout_seconds=60,
        context={"tenant": "tenant-a", "request": "report"},
    )
    checkpoint = AutonomousCheckpoint(
        goal_id=current_goal.id, iteration=2, steps_executed=2,
        observations=({"iteration": 1, "feedback": "continue"},),
        plan=plan(PlanStep("review", "Review report", "reviewer")),
        step_results=(StepExecutionResult(1, "draft", "writer", "completed", "Draft"),),
        evaluation=GoalEvaluation(False, "Needs review", "Review sources"),
    )
    envelope = AutonomousRunEnvelope(current_goal, checkpoint, remaining_timeout_seconds=42.5)
    restored = AutonomousRunEnvelope.from_json(envelope.to_json())
    assert restored == envelope
    assert restored.SCHEMA_VERSION == 1


def test_autonomous_run_envelope_rejects_goal_mismatch_and_bad_budget() -> None:
    with pytest.raises(ValueError, match="belong to its goal"):
        AutonomousRunEnvelope(goal(), AutonomousCheckpoint("other-goal", 1, 0), 10)
    with pytest.raises(ValueError, match="remaining timeout"):
        AutonomousRunEnvelope(goal(timeout_seconds=5), AutonomousCheckpoint("goal-1", 1, 0), 6)


def test_autonomous_run_envelope_rejects_malformed_goal_field_types() -> None:
    envelope = AutonomousRunEnvelope(
        goal(timeout_seconds=20), AutonomousCheckpoint("goal-1", 1, 0), 10
    )
    payload = json.loads(envelope.to_json())

    malformed_payloads = []
    for field, invalid_value in (
        ("success_criteria", "one criterion"),
        ("constraints", "one constraint"),
        ("success_criteria", None),
        ("constraints", {}),
    ):
        malformed = json.loads(json.dumps(payload))
        malformed["goal"][field] = invalid_value
        malformed_payloads.append(malformed)

    for malformed in malformed_payloads:
        with pytest.raises(PlanValidationError, match="must be an array"):
            AutonomousRunEnvelope.from_json(json.dumps(malformed))

    malformed = json.loads(json.dumps(payload))
    malformed["status"] = []
    with pytest.raises(PlanValidationError, match="status must be a string"):
        AutonomousRunEnvelope.from_json(json.dumps(malformed))


def test_autonomous_run_envelope_rejects_non_integer_schema_version() -> None:
    envelope = AutonomousRunEnvelope(
        goal(timeout_seconds=20), AutonomousCheckpoint("goal-1", 1, 0), 10
    )
    payload = json.loads(envelope.to_json())
    payload["schema_version"] = 1.0
    with pytest.raises(PlanValidationError, match="unsupported run envelope schema"):
        AutonomousRunEnvelope.from_json(json.dumps(payload))


def test_autonomous_run_envelope_rejects_duplicate_keys_and_unknown_schema() -> None:
    envelope = AutonomousRunEnvelope(
        goal(timeout_seconds=20), AutonomousCheckpoint("goal-1", 1, 0), 10
    )
    payload = envelope.to_json().replace('"schema_version": 1', '"schema_version": 2')
    with pytest.raises(PlanValidationError, match="unsupported run envelope schema"):
        AutonomousRunEnvelope.from_json(payload)
    with pytest.raises(PlanValidationError, match="unambiguous JSON"):
        AutonomousRunEnvelope.from_json('{"schema_version":1,"schema_version":1}')

@pytest.mark.asyncio
async def test_sqlite_run_envelope_store_persists_across_store_instances(tmp_path) -> None:
    database = tmp_path / "qae-runs.sqlite3"
    current_goal = goal(timeout_seconds=30)
    envelope = AutonomousRunEnvelope(
        current_goal,
        AutonomousCheckpoint(current_goal.id, 1, 0),
        remaining_timeout_seconds=20,
    )
    first_store = SQLiteRunEnvelopeStore(database)

    revision = await first_store.save(envelope)

    assert revision == 1
    restored = await SQLiteRunEnvelopeStore(database).load(current_goal.id)
    assert isinstance(restored, StoredAutonomousRunEnvelope)
    assert restored.revision == 1
    assert restored.envelope == envelope


@pytest.mark.asyncio
async def test_sqlite_run_envelope_store_checks_revisions_and_deletes(tmp_path) -> None:
    store = SQLiteRunEnvelopeStore(tmp_path / "qae-runs.sqlite3")
    current_goal = goal(timeout_seconds=30)
    envelope = AutonomousRunEnvelope(
        current_goal,
        AutonomousCheckpoint(current_goal.id, 1, 0),
        remaining_timeout_seconds=20,
    )

    assert await store.save(envelope) == 1
    with pytest.raises(CheckpointConflictError, match="revision conflict"):
        await store.save(envelope, expected_revision=0)
    assert await store.save(envelope, expected_revision=1) == 2
    with pytest.raises(CheckpointConflictError, match="revision conflict"):
        await store.delete(current_goal.id, expected_revision=1)

    assert await store.delete(current_goal.id, expected_revision=2) is True
    assert await store.load(current_goal.id) is None
    assert await store.delete(current_goal.id, expected_revision=0) is False


def test_sqlite_run_envelope_store_rejects_invalid_configuration(tmp_path) -> None:
    with pytest.raises(ValueError, match="persistent SQLite"):
        SQLiteRunEnvelopeStore(":memory:")
    with pytest.raises(ValueError, match="timeout_seconds"):
        SQLiteRunEnvelopeStore(tmp_path / "runs.sqlite3", timeout_seconds=float("nan"))
    with pytest.raises(ValueError, match="non-negative integer"):
        SQLiteRunEnvelopeStore(tmp_path / "runs.sqlite3")._validate_revision(True)

@pytest.mark.asyncio
async def test_runtime_persists_settled_boundary_and_resumes_with_explicit_replay(
    tmp_path,
) -> None:
    store = SQLiteRunEnvelopeStore(tmp_path / "runtime-resume.sqlite3")
    current_goal = goal(max_iterations=2, timeout_seconds=30)
    first_executor = Executor()

    class CommitThenInterruptStore:
        def __init__(self, inner):
            self.inner = inner
            self.interrupted = False

        async def save(self, envelope, *, expected_revision=0):
            revision = await self.inner.save(envelope, expected_revision=expected_revision)
            if not self.interrupted:
                self.interrupted = True
                raise RuntimeError("simulated interruption after durable save")
            return revision

        async def load(self, goal_id):
            return await self.inner.load(goal_id)

    interrupted = await AutonomousAgentRuntime(
        Planner(plan(PlanStep("draft", "Create draft", "writer"))),
        first_executor,
        Evaluator(GoalEvaluation(False, "Needs review", "Continue")),
    ).run(current_goal, store=CommitThenInterruptStore(store))
    assert interrupted.status == "failed"
    assert first_executor.calls == [(1, "draft")]

    saved = await store.load(current_goal.id)
    assert saved is not None and saved.revision == 1
    assert saved.envelope.status == "ready"
    assert saved.envelope.checkpoint.iteration == 2
    assert saved.envelope.checkpoint.steps_executed == 1

    second_executor = Executor()
    events = []
    resumed_runtime = AutonomousAgentRuntime(
        Planner(plan(PlanStep("review", "Review draft", "reviewer"))),
        second_executor,
        Evaluator(GoalEvaluation(True, "Review complete")),
        event_sink=events.append,
    )
    with pytest.raises(AutonomousError, match="allow_replay=True"):
        await resumed_runtime.resume(current_goal.id, store=store)

    resumed = await resumed_runtime.resume(
        current_goal.id, store=store, allow_replay=True
    )
    assert resumed.status == "completed"
    assert resumed.iterations == 2
    assert resumed.steps_executed == 2
    assert second_executor.calls == [(2, "review")]
    assert events[0].event_type == "run_resumed"
    assert resumed.checkpoint_revision == 2

    terminal = await store.load(current_goal.id)
    assert terminal is not None and terminal.revision == 2
    assert terminal.envelope.status == "completed"
    assert [item.step_id for item in terminal.envelope.checkpoint.step_results] == [
        "draft", "review"
    ]


@pytest.mark.asyncio
async def test_runtime_persists_incomplete_terminal_state_and_rejects_resume(
    tmp_path,
) -> None:
    store = SQLiteRunEnvelopeStore(tmp_path / "incomplete.sqlite3")
    current_goal = goal(max_iterations=1, timeout_seconds=20)
    runtime = AutonomousAgentRuntime(
        Planner(plan(PlanStep("draft", "Create draft", "writer"))),
        Executor(), Evaluator(GoalEvaluation(False, "More work needed")),
    )

    result = await runtime.run(current_goal, store=store)

    assert result.status == "incomplete"
    assert result.checkpoint_revision == 1
    stored = await store.load(current_goal.id)
    assert stored is not None and stored.envelope.status == "incomplete"
    with pytest.raises(AutonomousError, match="not resumable"):
        await runtime.resume(current_goal.id, store=store, allow_replay=True)


@pytest.mark.asyncio
async def test_runtime_checkpoint_compare_and_swap_rejects_stale_run(tmp_path) -> None:
    store = SQLiteRunEnvelopeStore(tmp_path / "stale-runtime.sqlite3")
    current_goal = goal(max_iterations=1, timeout_seconds=20)
    envelope = AutonomousRunEnvelope(
        current_goal, AutonomousCheckpoint(current_goal.id, 1, 0),
        remaining_timeout_seconds=10, status="ready",
    )
    assert await store.save(envelope) == 1
    executor = Executor()
    runtime = AutonomousAgentRuntime(
        Planner(plan(PlanStep("draft", "Create draft", "writer"))),
        executor, Evaluator(GoalEvaluation(True, "Done")),
    )

    result = await runtime.run(current_goal, store=store, expected_revision=0)

    assert result.status == "failed"
    assert "revision conflict" in (result.error or "")
    assert executor.calls == []
    latest = await store.load(current_goal.id)
    assert latest is not None and latest.revision == 1



@pytest.mark.asyncio
async def test_sqlite_step_journal_persists_intents_and_immutable_results(tmp_path) -> None:
    journal = SQLiteStepExecutionJournal(tmp_path / "steps.sqlite3")
    current_goal = goal()
    step = PlanStep("draft", "Create draft", "writer")
    args = {
        "goal_id": current_goal.id, "iteration": 1, "step_id": step.id,
        "description": step.description, "agent_name": step.assigned_to,
        "idempotency_key": "stable-key",
    }
    first = await journal.begin(**args)
    assert first.status == "started" and first.created
    restored = await SQLiteStepExecutionJournal(
        tmp_path / "steps.sqlite3"
    ).begin(**args)
    assert restored.status == "started" and not restored.created

    result = {
        "agent_name": "writer", "status": "completed",
        "content": "draft ready", "error": None,
    }
    settled = await journal.complete(
        goal_id=current_goal.id, iteration=1, step_id="draft", result=result,
    )
    assert settled.status == "completed"
    assert settled.result == result
    assert await journal.load(
        goal_id=current_goal.id, iteration=1, step_id="draft"
    ) == settled
    with pytest.raises(StepJournalConflictError, match="immutable"):
        await journal.complete(
            goal_id=current_goal.id, iteration=1, step_id="draft",
            result={**result, "content": "different"},
        )


@pytest.mark.asyncio
async def test_runtime_journal_recovers_settled_step_without_executor_replay(tmp_path) -> None:
    journal = SQLiteStepExecutionJournal(tmp_path / "runtime-steps.sqlite3")
    current_goal = goal(max_iterations=1)
    step = PlanStep("draft", "Create draft", "writer")
    first_executor = Executor()
    first = await AutonomousAgentRuntime(
        Planner(plan(step)), first_executor,
        Evaluator(GoalEvaluation(True, "Complete")),
    ).run(current_goal, journal=journal)
    assert first.status == "completed"
    assert first_executor.calls == [(1, "draft")]

    second_executor = Executor()
    recovered = await AutonomousAgentRuntime(
        Planner(plan(step)), second_executor,
        Evaluator(GoalEvaluation(True, "Complete")),
    ).run(current_goal, journal=journal)
    assert recovered.status == "completed"
    assert second_executor.calls == []
    assert recovered.step_results[0].content == "done:draft"


@pytest.mark.asyncio
async def test_runtime_journal_blocks_unresolved_intent_without_replaying(tmp_path) -> None:
    journal = SQLiteStepExecutionJournal(tmp_path / "unresolved.sqlite3")
    current_goal = goal(max_iterations=1)
    step = PlanStep("draft", "Create draft", "writer")
    await journal.begin(
        goal_id=current_goal.id, iteration=1, step_id=step.id,
        description=step.description, agent_name=step.assigned_to,
        idempotency_key=hashlib.sha256(
            f"{current_goal.id}\\\\0{1}\\\\0{step.id}".encode("utf-8")
        ).hexdigest(),
    )
    executor = Executor()
    result = await AutonomousAgentRuntime(
        Planner(plan(step)), executor,
        Evaluator(GoalEvaluation(True, "Complete")),
    ).run(current_goal, journal=journal)
    assert result.status == "failed"
    assert "without a result" in (result.error or "")
    assert executor.calls == []
