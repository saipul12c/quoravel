import asyncio
import threading

import pytest

import qae as qae_module
from qae import (
    AgentError,
    AgentOrchestrator,
    AgentRuntime,
    AgentSpec,
    AgentTask,
    ModelError,
    ModelRouter,
    NativeModelProvider,
)
from quoravel_model import ByteTokenizer, Tensor, TransformerLanguageModel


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


class RecordingProvider:
    def __init__(self, response: str) -> None:
        self.response = response
        self.models: list[str] = []

    async def complete(self, *, model: str, system: str, prompt: str) -> str:
        self.models.append(model)
        return self.response


@pytest.mark.asyncio
async def test_model_router_dispatches_each_model_to_its_provider() -> None:
    from qae import ModelRouter

    native = RecordingProvider("native response")
    compatible = RecordingProvider("compatible response")
    router = ModelRouter()
    router.register(native, ["quoravel-small", "quoravel-base"])
    router.register(compatible, ["external/local-model"])

    native_result = await router.complete(
        model="quoravel-small", system="system", prompt="prompt"
    )
    compatible_result = await router.complete(
        model="external/local-model", system="system", prompt="prompt"
    )

    assert native_result == "native response"
    assert compatible_result == "compatible response"
    assert native.models == ["quoravel-small"]
    assert compatible.models == ["external/local-model"]


@pytest.mark.asyncio
async def test_model_router_integrates_with_agent_runtime() -> None:
    from qae import ModelRouter

    native = RecordingProvider("owned model")
    router = ModelRouter().register(native, ["quoravel-native"])
    runtime = AgentRuntime(router, default_model="quoravel-native")

    result = await runtime.run(make_spec(), make_task())

    assert result.content == "owned model"
    assert native.models == ["quoravel-native"]


@pytest.mark.asyncio
async def test_model_router_rejects_unknown_and_duplicate_models() -> None:
    from qae import ModelRouter

    router = ModelRouter()
    provider = RecordingProvider("response")
    router.register(provider, ["model-a"])

    with pytest.raises(AgentError, match="already has a provider"):
        router.register(RecordingProvider("other"), ["model-a"])
    with pytest.raises(AgentError, match="No provider registered"):
        await router.complete(model="missing", system="system", prompt="prompt")


def test_model_router_validates_model_ids_and_can_unregister() -> None:
    from qae import ModelRouter

    router = ModelRouter()
    provider = RecordingProvider("response")
    with pytest.raises(ValueError, match="At least one"):
        router.register(provider, [])
    with pytest.raises(ValueError, match="non-empty strings"):
        router.register(provider, [" "])

    router.register(provider, ["model-a"])
    assert router.unregister("model-a") is True
    assert router.unregister("model-a") is False


def make_native_provider() -> NativeModelProvider:
    tokenizer = ByteTokenizer()
    model = TransformerLanguageModel(
        vocab_size=tokenizer.vocab_size,
        model_dim=4,
        num_heads=2,
        num_layers=1,
        feed_forward_dim=8,
        max_length=8,
        seed=3,
    )
    model.language_head.weight.data = Tensor.zeros(model.language_head.weight.data.shape)
    assert model.language_head.bias is not None
    bias = [0.0] * model.vocab_size
    bias[ord("A")] = 5.0
    model.language_head.bias.data = Tensor.from_data(bias, (model.vocab_size,))
    return NativeModelProvider(model, tokenizer, max_new_tokens=2)


@pytest.mark.asyncio
async def test_native_provider_runs_owned_model_through_agent_runtime() -> None:
    provider = make_native_provider()
    router = ModelRouter().register(provider, ["quoravel-native"])
    runtime = AgentRuntime(router, default_model="quoravel-native")
    spec = AgentSpec("worker", "worker", "Be concise.")
    task = AgentTask("native-1", "Say hello", "worker")

    result = await runtime.run(spec, task)

    assert result.content == "AA"


def test_native_provider_rejects_incompatible_tokenizer_vocabulary() -> None:
    tokenizer = ByteTokenizer()
    model = TransformerLanguageModel(12, 4, 2, 1, 8, 8)
    with pytest.raises(ModelError, match="vocabulary sizes"):
        NativeModelProvider(model, tokenizer)


def test_native_provider_validates_generation_configuration() -> None:
    tokenizer = ByteTokenizer()
    model = TransformerLanguageModel(tokenizer.vocab_size, 4, 2, 1, 8, 8)
    with pytest.raises(ValueError, match="max_new_tokens"):
        NativeModelProvider(model, tokenizer, max_new_tokens=0)


@pytest.mark.asyncio
async def test_native_provider_streams_incremental_text() -> None:
    provider = make_native_provider()
    chunks = [
        chunk async for chunk in provider.stream_complete(
            model="quoravel-native", system="Be concise.", prompt="Say hello"
        )
    ]
    assert "".join(chunks) == "AA"
    assert chunks == ["A", "A"]


@pytest.mark.asyncio
async def test_model_router_forwards_native_streaming() -> None:
    provider = make_native_provider()
    router = ModelRouter().register(provider, ["quoravel-native"])
    chunks = [
        chunk async for chunk in router.stream_complete(
            model="quoravel-native", system="Be concise.", prompt="Say hello"
        )
    ]
    assert chunks == ["A", "A"]


@pytest.mark.asyncio
async def test_native_provider_closes_generator_after_cancellation_during_next_token(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    entered = threading.Event()
    release = threading.Event()
    closed = threading.Event()

    def blocking_tokens(*_args, **_kwargs):
        try:
            yield ord("A")
            entered.set()
            release.wait(timeout=2)
            yield ord("B")
        finally:
            closed.set()

    monkeypatch.setattr(qae_module, "generate_tokens", blocking_tokens)
    provider = make_native_provider()
    stream = provider.stream_complete(
        model="quoravel-native", system="Be concise.", prompt="Say hello"
    )
    assert await stream.__anext__() == "A"

    pending = asyncio.create_task(stream.__anext__())
    assert await asyncio.to_thread(entered.wait, 1)
    asyncio.get_running_loop().call_later(0.05, release.set)
    pending.cancel()
    with pytest.raises(asyncio.CancelledError):
        await pending
    assert await asyncio.to_thread(closed.wait, 1)
