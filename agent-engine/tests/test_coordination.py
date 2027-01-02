import asyncio
import json

import pytest

from qae import AgentOrchestrator, AgentResult, AgentRuntime, AgentSpec
from qae_coordination import (
    AgentCoordinator,
    AgentProfile,
    CoordinationError,
    DelegationEnvelope,
    DelegationOutcome,
)


class RecordingProvider:
    def __init__(self, *, delay=0.0, fail_for=()):
        self.delay = delay
        self.fail_for = set(fail_for)
        self.prompts = []
        self.active = 0
        self.peak = 0
        self.started = asyncio.Event()

    async def complete(self, *, model, system, prompt):
        self.active += 1
        self.started.set()
        self.peak = max(self.peak, self.active)
        try:
            if self.delay:
                await asyncio.sleep(self.delay)
            payload = json.loads(prompt)
            self.prompts.append(payload)
            if payload["task"] in self.fail_for:
                raise RuntimeError("specialist failed")
            return f"done:{payload['task']}"
        finally:
            self.active -= 1


def make_coordinator(*, delay=0.0, fail_for=(), max_concurrency=2, max_depth=4):
    provider = RecordingProvider(delay=delay, fail_for=fail_for)
    orchestrator = AgentOrchestrator(AgentRuntime(provider, "local"))
    orchestrator.register(AgentSpec("researcher", "research", "Research carefully."))
    orchestrator.register(AgentSpec("writer", "writing", "Write clearly."))
    profiles = (
        AgentProfile("researcher", "specialist", ("research",)),
        AgentProfile("writer", "specialist", ("writing",)),
    )
    coordinator = AgentCoordinator(
        orchestrator, profiles, max_concurrency=max_concurrency, max_depth=max_depth
    )
    return coordinator, provider


def envelope(
    task_id="task-1", *, delegation_id=None, assigned_to="researcher",
    context=None, depth=1, correlation_id="corr-1", parent_task_id="parent-1",
    timeout_seconds=None, required_capabilities=(), depends_on=(),
):
    return DelegationEnvelope(
        delegation_id=delegation_id or f"delegation-{task_id}",
        correlation_id=correlation_id,
        parent_task_id=parent_task_id,
        task_id=task_id,
        assigned_to=assigned_to,
        description=f"perform {task_id}",
        context={} if context is None else context,
        depth=depth,
        timeout_seconds=timeout_seconds,
        required_capabilities=required_capabilities,
        depends_on=depends_on,
    )


def test_delegation_envelope_round_trip_is_stable():
    item = envelope(context={"topic": "quoravel", "tags": ["agent", "runtime"]})
    assert DelegationEnvelope.from_json(item.to_json()) == item


def test_delegation_envelope_reads_legacy_schema_v1_without_timeout():
    item = envelope().to_dict()
    item.pop("timeout_seconds")
    restored = DelegationEnvelope.from_json(json.dumps(item))
    assert restored.timeout_seconds is None
    assert restored == envelope()


def test_completed_delegation_outcome_requires_agent_result():
    item = envelope()
    with pytest.raises(CoordinationError, match="AgentResult"):
        DelegationOutcome(item, "completed", result={"content": "not an AgentResult"})


def test_delegation_required_capabilities_round_trip():
    item = envelope(required_capabilities=("research", "summarize"))
    restored = DelegationEnvelope.from_json(item.to_json())
    assert restored.required_capabilities == ("research", "summarize")


@pytest.mark.parametrize(
    "required_capabilities",
    [("research", "research"), ("",), ("research", 1), "research"],
)
def test_delegation_rejects_invalid_required_capabilities(required_capabilities):
    with pytest.raises(CoordinationError, match="required_capabilities"):
        envelope(required_capabilities=required_capabilities)


@pytest.mark.asyncio
async def test_delegation_rejects_specialist_missing_required_capability():
    coordinator, provider = make_coordinator()
    with pytest.raises(CoordinationError, match="lacks required capabilities"):
        await coordinator.delegate((
            envelope("needs-analysis", required_capabilities=("analysis",)),
        ))
    assert provider.active == 0
    assert provider.prompts == []


@pytest.mark.asyncio
async def test_delegation_accepts_specialist_with_required_capabilities():
    coordinator, provider = make_coordinator()
    outcomes = await coordinator.delegate((
        envelope("research-task", required_capabilities=("research",)),
    ))
    assert outcomes[0].status == "completed"
    assert provider.prompts[0]["task"] == "perform research-task"


def test_delegation_envelope_rejects_duplicate_json_keys():
    raw = '{"schema_version":1,"delegation_id":"a","delegation_id":"b"}'
    with pytest.raises(CoordinationError, match="duplicate JSON field"):
        DelegationEnvelope.from_json(raw)


def test_delegation_envelope_rejects_boolean_schema_version():
    item = envelope().to_dict()
    item["schema_version"] = True
    with pytest.raises(CoordinationError, match="schema version"):
        DelegationEnvelope.from_json(json.dumps(item))


def test_delegation_envelope_rejects_unknown_or_missing_fields():
    item = envelope().to_dict()
    item["unexpected"] = True
    with pytest.raises(CoordinationError, match="missing or unknown"):
        DelegationEnvelope.from_json(json.dumps(item))


@pytest.mark.parametrize("bad_context", [
    {"number": float("nan")},
    {"nested": object()},
    {1: "non-string-key"},
])
def test_delegation_context_rejects_non_json_values(bad_context):
    with pytest.raises(CoordinationError):
        envelope(context=bad_context)


def test_profile_must_reference_registered_agent():
    coordinator_orchestrator = AgentOrchestrator(
        AgentRuntime(RecordingProvider(), "local")
    )
    with pytest.raises(CoordinationError, match="unregistered agent"):
        AgentCoordinator(
            coordinator_orchestrator,
            (AgentProfile("missing", "specialist"),),
        )


def test_coordinator_policy_and_profiles_are_read_only():
    coordinator, _ = make_coordinator()
    with pytest.raises(AttributeError):
        coordinator.max_concurrency = 100
    with pytest.raises(TypeError):
        coordinator.profiles["attacker"] = AgentProfile("researcher", "specialist")


@pytest.mark.asyncio
async def test_delegation_preserves_input_order_and_correlation():
    coordinator, _ = make_coordinator(delay=0.01)
    items = (
        envelope("first"),
        envelope("second", assigned_to="writer"),
        envelope("third"),
    )
    outcomes = await coordinator.delegate(items)
    assert [outcome.envelope.task_id for outcome in outcomes] == [
        "first", "second", "third"
    ]
    assert all(outcome.status == "completed" for outcome in outcomes)
    assert all(outcome.envelope.correlation_id == "corr-1" for outcome in outcomes)


@pytest.mark.asyncio
async def test_delegation_enforces_concurrency_limit():
    coordinator, provider = make_coordinator(delay=0.02, max_concurrency=2)
    items = tuple(envelope(f"task-{index}") for index in range(6))
    outcomes = await coordinator.delegate(items)
    assert all(outcome.status == "completed" for outcome in outcomes)
    assert provider.peak == 2


@pytest.mark.asyncio
async def test_specialist_failure_is_reported_without_losing_other_results():
    coordinator, _ = make_coordinator(fail_for={"perform bad"})
    outcomes = await coordinator.delegate((
        envelope("good"),
        envelope("bad"),
        envelope("also-good", assigned_to="writer"),
    ))
    assert [outcome.status for outcome in outcomes] == [
        "completed", "failed", "completed"
    ]
    assert "RuntimeError" in outcomes[1].error


@pytest.mark.asyncio
async def test_batch_rejects_duplicate_ids_and_mixed_correlation():
    coordinator, _ = make_coordinator()
    with pytest.raises(CoordinationError, match="delegation IDs"):
        await coordinator.delegate((
            envelope("one", delegation_id="duplicate"),
            envelope("two", delegation_id="duplicate"),
        ))
    with pytest.raises(CoordinationError, match="correlation_id"):
        await coordinator.delegate((
            envelope("one"),
            envelope("two", correlation_id="other"),
        ))


@pytest.mark.asyncio
async def test_batch_rejects_different_parent_task_ids():
    coordinator, _ = make_coordinator()
    with pytest.raises(CoordinationError, match="parent_task_id"):
        await coordinator.delegate((
            envelope("one", parent_task_id="parent-a"),
            envelope("two", parent_task_id="parent-b"),
        ))


@pytest.mark.asyncio
async def test_batch_rejects_delegation_budget_overflow():
    coordinator, _ = make_coordinator()
    coordinator = AgentCoordinator(
        coordinator.orchestrator,
        tuple(coordinator.profiles.values()),
        max_delegations=1,
    )
    with pytest.raises(CoordinationError, match="max_delegations"):
        await coordinator.delegate((envelope("one"), envelope("two")))


@pytest.mark.asyncio
async def test_batch_rejects_supervisor_target_and_depth_overflow():
    coordinator, _ = make_coordinator()
    with pytest.raises(CoordinationError, match="not a registered specialist"):
        await coordinator.delegate((envelope(assigned_to="missing"),))
    limited, _ = make_coordinator(max_depth=1)
    with pytest.raises(CoordinationError, match="max_depth"):
        await limited.delegate((envelope(depth=2),))


@pytest.mark.asyncio
async def test_each_specialist_receives_an_isolated_context_copy():
    coordinator, provider = make_coordinator()
    shared = {"items": ["original"]}
    first = envelope("one", context=shared)
    second = envelope("two", context=shared, assigned_to="writer")
    shared["items"].append("mutated-after-envelope")
    await coordinator.delegate((first, second))
    assert all(
        call["context"] == {"items": ["original"]}
        for call in provider.prompts
    )



@pytest.mark.parametrize("timeout_seconds", [0, -1, float("nan"), float("inf"), True])
def test_delegation_timeout_must_be_finite_and_positive(timeout_seconds):
    with pytest.raises(CoordinationError, match="timeout_seconds"):
        envelope(timeout_seconds=timeout_seconds)


@pytest.mark.asyncio
async def test_delegation_deadline_cancels_slow_specialist_and_reports_timeout():
    coordinator, provider = make_coordinator(delay=0.2)
    outcomes = await coordinator.delegate((
        envelope("slow", timeout_seconds=0.01),
        envelope("fast", assigned_to="writer", timeout_seconds=1.0),
    ))
    assert [outcome.status for outcome in outcomes] == ["failed", "completed"]
    assert "exceeded 0.01 seconds" in outcomes[0].error
    assert provider.active == 0


@pytest.mark.asyncio
async def test_provider_timeout_is_not_misreported_as_deadline_expiry():
    class TimeoutProvider(RecordingProvider):
        async def complete(self, *, model, system, prompt):
            raise TimeoutError("provider transport timed out")

    provider = TimeoutProvider()
    orchestrator = AgentOrchestrator(AgentRuntime(provider, "local"))
    orchestrator.register(AgentSpec("researcher", "research", "Research carefully."))
    coordinator = AgentCoordinator(
        orchestrator, (AgentProfile("researcher", "specialist"),)
    )
    outcomes = await coordinator.delegate((envelope("provider-timeout", timeout_seconds=1),))
    assert outcomes[0].status == "failed"
    assert "provider transport timed out" in outcomes[0].error


@pytest.mark.asyncio
async def test_cancellation_is_not_converted_into_a_failed_outcome():
    coordinator, provider = make_coordinator(delay=1.0)
    running = asyncio.create_task(
        coordinator.delegate((envelope("slow"),))
    )
    await provider.started.wait()
    running.cancel()
    with pytest.raises(asyncio.CancelledError):
        await running



@pytest.mark.asyncio
async def test_dependency_waves_execute_after_prerequisites_and_preserve_input_order():
    coordinator, provider = make_coordinator()
    first = envelope("child", depends_on=("parent-delegation",))
    parent = envelope("parent", delegation_id="parent-delegation")
    independent = envelope("independent", assigned_to="writer")
    outcomes = await coordinator.delegate_waves((first, parent, independent))
    assert [item.envelope.task_id for item in outcomes] == [
        "child", "parent", "independent"
    ]
    assert all(item.status == "completed" for item in outcomes)
    assert [item["task"] for item in provider.prompts].index("perform parent") < [
        item["task"] for item in provider.prompts
    ].index("perform child")


@pytest.mark.asyncio
async def test_dependency_failure_blocks_dependent_without_dispatch():
    coordinator, provider = make_coordinator(fail_for={"perform parent"})
    parent = envelope("parent", delegation_id="parent-delegation")
    child = envelope("child", depends_on=("parent-delegation",))
    outcomes = await coordinator.delegate_waves((parent, child))
    assert [item.status for item in outcomes] == ["failed", "failed"]
    assert "DependencyFailed" in outcomes[1].error
    assert [item["task"] for item in provider.prompts] == ["perform parent"]


@pytest.mark.asyncio
async def test_dependency_waves_reject_unknown_dependencies_and_cycles():
    coordinator, _ = make_coordinator()
    with pytest.raises(CoordinationError, match="unknown IDs"):
        await coordinator.delegate_waves((
            envelope("child", depends_on=("missing",)),
        ))
    one = envelope("one", delegation_id="one", depends_on=("two",))
    two = envelope("two", delegation_id="two", depends_on=("one",))
    with pytest.raises(CoordinationError, match="cycle"):
        await coordinator.delegate_waves((one, two))


def test_delegation_dependencies_are_optional_for_legacy_schema_v1():
    item = envelope()
    data = item.to_dict()
    data.pop("depends_on")
    restored = DelegationEnvelope.from_json(json.dumps(data))
    assert restored.depends_on == ()



def test_coordinator_enforces_run_wide_delegation_budget_across_batches():
    provider = RecordingProvider()
    orchestrator = AgentOrchestrator(AgentRuntime(provider, "local"))
    orchestrator.register(AgentSpec("researcher", "research", "Research carefully."))
    coordinator = AgentCoordinator(
        orchestrator,
        (AgentProfile("researcher", "specialist", ("research",)),),
        max_total_delegations=2,
    )
    assert coordinator.delegations_remaining == 2
    assert coordinator.delegations_used == 0


@pytest.mark.asyncio
async def test_run_wide_budget_is_consumed_across_delegate_calls():
    coordinator, _ = make_coordinator()
    coordinator = AgentCoordinator(
        coordinator.orchestrator,
        tuple(coordinator.profiles.values()),
        max_total_delegations=2,
    )
    first = await coordinator.delegate((envelope("first"),))
    second = await coordinator.delegate((envelope("second"),))
    assert all(item.status == "completed" for item in (*first, *second))
    assert coordinator.delegations_used == 2
    assert coordinator.delegations_remaining == 0
    with pytest.raises(CoordinationError, match="run-wide"):
        await coordinator.delegate((envelope("third"),))


@pytest.mark.asyncio
async def test_coordinator_rejects_reused_delegation_and_task_ids_across_batches():
    coordinator, _ = make_coordinator()
    await coordinator.delegate((envelope("original"),))
    with pytest.raises(CoordinationError, match="delegation IDs"):
        await coordinator.delegate((
            envelope("different-task", delegation_id="delegation-original"),
        ))
    with pytest.raises(CoordinationError, match="task IDs"):
        await coordinator.delegate((envelope("original", delegation_id="new-delegation"),))


def test_run_wide_budget_must_be_positive_integer():
    coordinator, _ = make_coordinator()
    for invalid in (0, -1, True, 1.5):
        with pytest.raises(CoordinationError, match="max_total_delegations"):
            AgentCoordinator(
                coordinator.orchestrator,
                tuple(coordinator.profiles.values()),
                max_total_delegations=invalid,
            )



@pytest.mark.asyncio
async def test_dependency_waves_preflight_correlation_and_budget_before_any_dispatch():
    coordinator, provider = make_coordinator()
    with pytest.raises(CoordinationError, match="correlation_id"):
        await coordinator.delegate_waves((
            envelope("first"),
            envelope("second", correlation_id="other", depends_on=("delegation-first",)),
        ))
    assert provider.prompts == []

    limited = AgentCoordinator(
        coordinator.orchestrator,
        tuple(coordinator.profiles.values()),
        max_total_delegations=1,
    )
    with pytest.raises(CoordinationError, match="run-wide"):
        await limited.delegate_waves((
            envelope("parent", delegation_id="parent"),
            envelope("child", delegation_id="child", depends_on=("parent",)),
        ))
    assert provider.prompts == []


@pytest.mark.asyncio
async def test_dependency_waves_preflight_capabilities_before_any_dispatch():
    coordinator, provider = make_coordinator()
    with pytest.raises(CoordinationError, match="lacks required capabilities"):
        await coordinator.delegate_waves((
            envelope("parent", delegation_id="parent"),
            envelope(
                "child", delegation_id="child", depends_on=("parent",),
                required_capabilities=("secret-admin",),
            ),
        ))
    assert provider.prompts == []



def test_specialist_selection_uses_priority_and_stable_tie_breaking():
    coordinator, _ = make_coordinator()
    coordinator = AgentCoordinator(
        coordinator.orchestrator,
        (
            AgentProfile("researcher", "specialist", ("research",), priority=3),
            AgentProfile("writer", "specialist", ("writing",), priority=8),
        ),
    )
    assert coordinator.select_specialist() == "writer"
    assert coordinator.select_specialist(("research",)) == "researcher"


def test_specialist_selection_preference_and_exclusion_are_explicit():
    coordinator, _ = make_coordinator()
    coordinator = AgentCoordinator(
        coordinator.orchestrator,
        (
            AgentProfile("researcher", "specialist", ("research",), priority=1),
            AgentProfile("writer", "specialist", ("writing",), priority=9),
        ),
    )
    assert coordinator.select_specialist(preferred_agents=("researcher",)) == "researcher"
    assert coordinator.select_specialist(excluded_agents=("writer",)) == "researcher"


def test_specialist_selection_fails_closed_when_no_candidate_matches():
    coordinator, _ = make_coordinator()
    with pytest.raises(CoordinationError, match="no registered specialist"):
        coordinator.select_specialist(("unavailable-capability",))
    with pytest.raises(CoordinationError, match="preferred_agents"):
        coordinator.select_specialist(preferred_agents=("researcher", "researcher"))


@pytest.mark.parametrize("priority", [True, 1.5, "high"])
def test_agent_profile_priority_must_be_integer(priority):
    with pytest.raises(CoordinationError, match="priority"):
        AgentProfile("researcher", "specialist", priority=priority)



def test_conflict_resolution_uses_highest_priority_with_stable_tie_break():
    coordinator, _ = make_coordinator()
    coordinator = AgentCoordinator(
        coordinator.orchestrator,
        (
            AgentProfile("researcher", "specialist", ("research",), priority=5),
            AgentProfile("writer", "specialist", ("writing",), priority=5),
        ),
    )
    candidates = (
        AgentResult("shared-task", "writer", "draft from writer"),
        AgentResult("shared-task", "researcher", "draft from researcher"),
    )
    assert coordinator.resolve_conflict(candidates).agent_name == "researcher"


def test_conflict_resolution_supports_first_success_and_exact_consensus():
    coordinator, _ = make_coordinator()
    candidates = (
        AgentResult("shared-task", "researcher", "  same answer  "),
        AgentResult("shared-task", "writer", "same answer"),
    )
    assert coordinator.resolve_conflict(
        candidates, strategy="first_success"
    ).agent_name == "researcher"
    assert coordinator.resolve_conflict(
        candidates, strategy="consensus"
    ).agent_name == "researcher"


def test_conflict_resolution_fails_closed_on_disagreement_or_invalid_candidates():
    coordinator, _ = make_coordinator()
    candidates = (
        AgentResult("shared-task", "researcher", "answer A"),
        AgentResult("shared-task", "writer", "answer B"),
    )
    with pytest.raises(CoordinationError, match="consensus"):
        coordinator.resolve_conflict(candidates, strategy="consensus")
    with pytest.raises(CoordinationError, match="task_id"):
        coordinator.resolve_conflict((
            AgentResult("task-a", "researcher", "A"),
            AgentResult("task-b", "writer", "B"),
        ))
    with pytest.raises(CoordinationError, match="no successful"):
        coordinator.resolve_conflict((
            AgentResult("shared-task", "researcher", "failure", success=False),
        ))
    with pytest.raises(CoordinationError, match="unsupported"):
        coordinator.resolve_conflict(candidates, strategy="random")


def test_delegation_context_is_deeply_immutable_and_detached():
    source = {"nested": {"items": ["before"]}}
    item = envelope(context=source)
    source["nested"]["items"].append("after")
    assert item.context["nested"]["items"] == ("before",)
    with pytest.raises(TypeError):
        item.context["nested"]["new"] = True
    with pytest.raises(AttributeError):
        item.context["nested"]["items"].append("blocked")
    payload = item.to_dict()
    payload["context"]["nested"]["items"].append("wire-only")
    assert item.context["nested"]["items"] == ("before",)
    assert DelegationEnvelope.from_json(item.to_json()) == item
