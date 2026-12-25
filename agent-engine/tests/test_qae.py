import pytest

from qae import (
    AgentError,
    AgentOrchestrator,
    AgentRuntime,
    AgentSpec,
    AgentTask,
)


class FakeProvider:
    def __init__(self, response: str = "completed") -> None:
        self.response = response
        self.calls: list[dict[str, str]] = []

    async def complete(self, *, model: str, system: str, prompt: str) -> str:
        self.calls.append({"model": model, "system": system, "prompt": prompt})
        return self.response


def make_spec(name: str = "worker") -> AgentSpec:
    return AgentSpec(name=name, role="Test worker", system_prompt="Be precise.")


def make_task(assigned_to: str = "worker") -> AgentTask:
    return AgentTask(id="task-1", description="Do a test task", assigned_to=assigned_to)


def test_agent_spec_rejects_blank_required_fields() -> None:
    with pytest.raises(ValueError):
        AgentSpec(name=" ", role="worker", system_prompt="prompt")


def test_agent_task_rejects_blank_required_fields() -> None:
    with pytest.raises(ValueError):
        AgentTask(id="", description="task", assigned_to="worker")


@pytest.mark.asyncio
async def test_runtime_uses_default_model_and_returns_result() -> None:
    provider = FakeProvider("done")
    runtime = AgentRuntime(provider, default_model="local-model")

    result = await runtime.run(make_spec(), make_task())

    assert result.success is True
    assert result.task_id == "task-1"
    assert result.agent_name == "worker"
    assert result.content == "done"
    assert provider.calls[0]["model"] == "local-model"
    assert '"task": "Do a test task"' in provider.calls[0]["prompt"]


@pytest.mark.asyncio
async def test_agent_specific_model_overrides_default() -> None:
    provider = FakeProvider()
    runtime = AgentRuntime(provider, default_model="default")

    await runtime.run(
        AgentSpec("worker", "worker", "prompt", model="specialized"),
        make_task(),
    )

    assert provider.calls[0]["model"] == "specialized"


@pytest.mark.asyncio
async def test_runtime_rejects_task_assigned_to_another_agent() -> None:
    runtime = AgentRuntime(FakeProvider(), default_model="local")

    with pytest.raises(ValueError, match="not"):
        await runtime.run(make_spec(), make_task("other"))


def test_orchestrator_rejects_duplicate_agent_names() -> None:
    orchestrator = AgentOrchestrator(AgentRuntime(FakeProvider(), "local"))
    orchestrator.register(make_spec())

    with pytest.raises(ValueError, match="already registered"):
        orchestrator.register(make_spec())


@pytest.mark.asyncio
async def test_orchestrator_dispatches_to_registered_agent() -> None:
    orchestrator = AgentOrchestrator(AgentRuntime(FakeProvider("delegated"), "local"))
    orchestrator.register(make_spec())

    result = await orchestrator.dispatch(make_task())

    assert result.content == "delegated"
    assert [agent.name for agent in orchestrator.agents] == ["worker"]


@pytest.mark.asyncio
async def test_orchestrator_rejects_unknown_agent() -> None:
    orchestrator = AgentOrchestrator(AgentRuntime(FakeProvider(), "local"))

    with pytest.raises(AgentError, match="No agent registered"):
        await orchestrator.dispatch(make_task())
