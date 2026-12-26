"""Quoravel Agent Engine (QAE) — safe, local-first agent runtime foundation.

This first vertical slice deliberately supports planning and text inference only.
It does not execute shell commands or arbitrary model-generated code.
"""
from __future__ import annotations

import asyncio
import json
import math
import threading
import urllib.error
import urllib.request
from collections.abc import AsyncIterator
from dataclasses import dataclass, field
from typing import Any, Protocol

from quoravel_model.bpe import BPETokenizer
from quoravel_model.generation import GenerationError, generate, generate_tokens
from quoravel_model.tokenizer import ByteTokenizer, TokenizerError
from quoravel_model.transformer import TransformerLanguageModel


class AgentError(RuntimeError):
    """Base exception for agent runtime failures."""


class ModelError(AgentError):
    """Raised when a local model request fails."""


@dataclass(frozen=True, slots=True)
class AgentSpec:
    name: str
    role: str
    system_prompt: str
    model: str | None = None

    def __post_init__(self) -> None:
        if not self.name.strip():
            raise ValueError("Agent name must not be empty")
        if not self.role.strip():
            raise ValueError("Agent role must not be empty")
        if not self.system_prompt.strip():
            raise ValueError("Agent system_prompt must not be empty")


@dataclass(frozen=True, slots=True)
class AgentTask:
    id: str
    description: str
    assigned_to: str
    context: dict[str, Any] = field(default_factory=dict)

    def __post_init__(self) -> None:
        if not self.id.strip() or not self.description.strip():
            raise ValueError("Task id and description must not be empty")
        if not self.assigned_to.strip():
            raise ValueError("Task assigned_to must not be empty")


@dataclass(frozen=True, slots=True)
class AgentResult:
    task_id: str
    agent_name: str
    content: str
    success: bool = True
    metadata: dict[str, Any] = field(default_factory=dict)


class ModelProvider(Protocol):
    async def complete(
        self,
        *,
        model: str,
        system: str,
        prompt: str,
    ) -> str: ...


class StreamingModelProvider(Protocol):
    """Optional provider capability for incremental text generation."""

    def stream_complete(
        self, *, model: str, system: str, prompt: str
    ) -> AsyncIterator[str]: ...


class OllamaProvider:
    """Minimal async adapter for Ollama's /api/chat endpoint."""

    def __init__(
        self,
        base_url: str = "http://127.0.0.1:11434",
        timeout: float = 120.0,
    ) -> None:
        self.base_url = base_url.rstrip("/")
        self.timeout = timeout

    async def complete(
        self,
        *,
        model: str,
        system: str,
        prompt: str,
    ) -> str:
        return await asyncio.to_thread(
            self._complete_sync,
            model=model,
            system=system,
            prompt=prompt,
        )

    async def stream_complete(
        self, *, model: str, system: str, prompt: str
    ) -> AsyncIterator[str]:
        """Stream Ollama's newline-delimited JSON chat response."""
        if not isinstance(model, str) or not model.strip():
            raise ModelError("An Ollama model ID must be provided")
        if not isinstance(system, str) or not isinstance(prompt, str):
            raise TypeError("system and prompt must be strings")
        iterator = self._stream_sync(model=model, system=system, prompt=prompt)

        def next_chunk() -> tuple[bool, str | None]:
            try:
                return True, next(iterator)
            except StopIteration:
                return False, None

        try:
            while True:
                available, chunk = await asyncio.to_thread(next_chunk)
                if not available:
                    break
                if chunk:
                    yield chunk
        finally:
            await asyncio.to_thread(iterator.close)

    def _stream_sync(self, *, model: str, system: str, prompt: str):
        payload = json.dumps({
            "model": model,
            "stream": True,
            "messages": [
                {"role": "system", "content": system},
                {"role": "user", "content": prompt},
            ],
        }).encode("utf-8")
        request = urllib.request.Request(
            f"{self.base_url}/api/chat",
            data=payload,
            headers={"Content-Type": "application/json"},
            method="POST",
        )
        received_content = False
        try:
            with urllib.request.urlopen(request, timeout=self.timeout) as response:
                for raw_line in response:
                    line = raw_line.strip()
                    if not line:
                        continue
                    try:
                        data = json.loads(line.decode("utf-8"))
                    except (UnicodeDecodeError, json.JSONDecodeError) as error:
                        raise ModelError("Ollama returned an invalid streaming event") from error
                    if not isinstance(data, dict):
                        raise ModelError("Ollama returned an invalid streaming event")
                    if data.get("error"):
                        raise ModelError("Ollama streaming request failed")
                    message = data.get("message", {})
                    content = message.get("content", "") if isinstance(message, dict) else ""
                    if content:
                        if not isinstance(content, str):
                            raise ModelError("Ollama returned a non-text streaming chunk")
                        received_content = True
                        yield content
                    if data.get("done") is True:
                        break
        except (urllib.error.URLError, TimeoutError) as error:
            raise ModelError(f"Local model streaming request failed: {error}") from error
        if not received_content:
            raise ModelError("Ollama returned an empty or invalid streaming response")

    def _complete_sync(self, *, model: str, system: str, prompt: str) -> str:
        payload = json.dumps({
            "model": model,
            "stream": False,
            "messages": [
                {"role": "system", "content": system},
                {"role": "user", "content": prompt},
            ],
        }).encode("utf-8")
        request = urllib.request.Request(
            f"{self.base_url}/api/chat",
            data=payload,
            headers={"Content-Type": "application/json"},
            method="POST",
        )
        try:
            with urllib.request.urlopen(request, timeout=self.timeout) as response:
                data = json.loads(response.read().decode("utf-8"))
        except (urllib.error.URLError, TimeoutError, json.JSONDecodeError) as exc:
            raise ModelError(f"Local model request failed: {exc}") from exc

        message = data.get("message", {})
        content = message.get("content")
        if not isinstance(content, str) or not content.strip():
            raise ModelError("Local model returned an empty or invalid response")
        return content


class NativeModelProvider:
    """Run a Quoravel-owned Transformer and tokenizer through the QAE provider API.

    One provider instance owns one in-memory model/tokenizer pair. Register it
    under the model ID (or aliases) that should route to this native model.
    Model weights are never downloaded and no external runtime is required.
    """

    def __init__(
        self,
        model: TransformerLanguageModel,
        tokenizer: ByteTokenizer | BPETokenizer,
        *,
        max_new_tokens: int = 128,
        do_sample: bool = False,
        temperature: float = 1.0,
        top_k: int | None = None,
        seed: int = 0,
    ) -> None:
        if not isinstance(model, TransformerLanguageModel):
            raise TypeError("model must be a TransformerLanguageModel")
        if not isinstance(tokenizer, (ByteTokenizer, BPETokenizer)):
            raise TypeError("tokenizer must be a ByteTokenizer or BPETokenizer")
        if model.vocab_size != tokenizer.vocab_size:
            raise ModelError("native model and tokenizer vocabulary sizes do not match")
        if (
            isinstance(max_new_tokens, bool)
            or not isinstance(max_new_tokens, int)
            or max_new_tokens <= 0
        ):
            raise ValueError("max_new_tokens must be a positive integer")
        if not isinstance(do_sample, bool):
            raise TypeError("do_sample must be a boolean")
        if isinstance(temperature, bool) or not isinstance(temperature, (int, float)):
            raise ValueError("temperature must be a finite positive number")
        if not math.isfinite(float(temperature)) or float(temperature) <= 0:
            raise ValueError("temperature must be a finite positive number")
        if top_k is not None and (
            isinstance(top_k, bool) or not isinstance(top_k, int)
            or not 1 <= top_k <= model.vocab_size
        ):
            raise ValueError("top_k must be between 1 and model vocabulary size")
        if isinstance(seed, bool) or not isinstance(seed, int):
            raise TypeError("seed must be an integer")
        self.model = model
        self.tokenizer = tokenizer
        self.max_new_tokens = max_new_tokens
        self.do_sample = do_sample
        self.temperature = float(temperature)
        self.top_k = top_k
        self.seed = seed
        self.eos_token_id = tokenizer.special_token_ids.get("<|qv_eos|>")

    @classmethod
    def from_artifact(
        cls,
        artifact_path: str,
        **provider_options: Any,
    ) -> NativeModelProvider:
        """Create a native provider from a validated on-disk model artifact."""
        from quoravel_model import load_model_artifact

        artifact = load_model_artifact(artifact_path)
        return cls(artifact.model, artifact.tokenizer, **provider_options)

    async def complete(
        self,
        *,
        model: str,
        system: str,
        prompt: str,
    ) -> str:
        if not isinstance(model, str) or not model.strip():
            raise ModelError("A native model ID must be provided")
        if not isinstance(system, str) or not isinstance(prompt, str):
            raise TypeError("system and prompt must be strings")
        return await asyncio.to_thread(
            self._complete_sync, system=system, prompt=prompt
        )

    async def stream_complete(
        self, *, model: str, system: str, prompt: str
    ) -> AsyncIterator[str]:
        """Yield decoded text as native tokens arrive; cancellation stops between tokens."""
        if not isinstance(model, str) or not model.strip():
            raise ModelError("A native model ID must be provided")
        if not isinstance(system, str) or not isinstance(prompt, str):
            raise TypeError("system and prompt must be strings")
        formatted_prompt = (
            f"System:\n{system.strip()}\n\n"
            f"User:\n{prompt.strip()}\n\n"
            "Assistant:\n"
        )
        prompt_ids = self.tokenizer.encode(formatted_prompt)
        if not prompt_ids:
            raise ModelError("Native model prompt encoded to an empty token sequence")
        generated_ids: list[int] = []
        previous_text = ""
        iterator = generate_tokens(
            self.model,
            prompt_ids,
            max_new_tokens=self.max_new_tokens,
            eos_token_id=self.eos_token_id,
            do_sample=self.do_sample,
            temperature=self.temperature,
            top_k=self.top_k,
            seed=self.seed,
        )

        iterator_lock = threading.Lock()

        def next_token() -> tuple[bool, int | None]:
            with iterator_lock:
                try:
                    return True, next(iterator)
                except StopIteration:
                    return False, None

        def close_iterator() -> None:
            with iterator_lock:
                iterator.close()

        try:
            while True:
                has_token, token_id = await asyncio.to_thread(next_token)
                if not has_token or token_id is None:
                    break
                generated_ids.append(token_id)
                decoded = self.tokenizer.decode(generated_ids, skip_special_tokens=True)
                # Keep an incomplete trailing UTF-8 sequence buffered until a later token arrives.
                safe_text = decoded.rstrip("\ufffd")
                delta = (
                    safe_text[len(previous_text):]
                    if safe_text.startswith(previous_text)
                    else safe_text
                )
                previous_text = safe_text
                if delta:
                    yield delta
            final_text = self.tokenizer.decode(generated_ids, skip_special_tokens=True)
            if final_text.startswith(previous_text) and final_text[len(previous_text):]:
                yield final_text[len(previous_text):]
                previous_text = final_text
        except (GenerationError, TokenizerError) as error:
            raise ModelError(f"Native model inference failed: {error}") from error
        finally:
            # to_thread work cannot be stopped by task cancellation. Serialize
            # close() behind next() so the generator is never closed while executing.
            await asyncio.to_thread(close_iterator)
        if not previous_text.strip():
            raise ModelError("Native model returned an empty response")

    def _complete_sync(self, *, system: str, prompt: str) -> str:
        formatted_prompt = (
            f"System:\n{system.strip()}\n\n"
            f"User:\n{prompt.strip()}\n\n"
            "Assistant:\n"
        )
        prompt_ids = self.tokenizer.encode(formatted_prompt)
        if not prompt_ids:
            raise ModelError("Native model prompt encoded to an empty token sequence")
        try:
            generated = generate(
                self.model,
                prompt_ids,
                max_new_tokens=self.max_new_tokens,
                eos_token_id=self.eos_token_id,
                do_sample=self.do_sample,
                temperature=self.temperature,
                top_k=self.top_k,
                seed=self.seed,
            )
            response = self.tokenizer.decode(
                generated[len(prompt_ids):], skip_special_tokens=True
            ).strip()
        except (GenerationError, TokenizerError) as error:
            raise ModelError(f"Native model inference failed: {error}") from error
        if not response:
            raise ModelError("Native model returned an empty response")
        return response


class ModelRouter:
    """Routes model IDs to explicitly registered providers.

    Providers are injected by the application. A native Quoravel inference
    backend and third-party adapters can therefore share the same runtime
    contract without making any one backend mandatory.
    """

    def __init__(self) -> None:
        self._routes: dict[str, ModelProvider] = {}

    def register(self, provider: ModelProvider, models: tuple[str, ...] | list[str]) -> ModelRouter:
        if isinstance(models, str) or not models:
            raise ValueError("At least one model ID must be provided")
        normalized = tuple(dict.fromkeys(models))
        if any(not isinstance(model, str) or not model.strip() for model in normalized):
            raise ValueError("Model IDs must be non-empty strings")
        duplicates = [model for model in normalized if model in self._routes]
        if duplicates:
            raise ModelError(f"Model already has a provider: {', '.join(duplicates)}")
        for model in normalized:
            self._routes[model] = provider
        return self

    def unregister(self, model: str) -> bool:
        return self._routes.pop(model, None) is not None

    @property
    def models(self) -> tuple[str, ...]:
        return tuple(self._routes)

    async def complete(self, *, model: str, system: str, prompt: str) -> str:
        provider = self._routes.get(model)
        if provider is None:
            raise ModelError(f'No provider registered for model "{model}"')
        return await provider.complete(model=model, system=system, prompt=prompt)

    async def stream_complete(
        self, *, model: str, system: str, prompt: str
    ) -> AsyncIterator[str]:
        provider = self._routes.get(model)
        if provider is None:
            raise ModelError(f'No provider registered for model "{model}"')
        stream_method = getattr(provider, "stream_complete", None)
        if callable(stream_method):
            iterator = stream_method(model=model, system=system, prompt=prompt)
            try:
                async for chunk in iterator:
                    yield chunk
            finally:
                close = getattr(iterator, "aclose", None)
                if callable(close):
                    await close()
        else:
            content = await provider.complete(model=model, system=system, prompt=prompt)
            yield content


class AgentRuntime:
    def __init__(self, provider: ModelProvider, default_model: str) -> None:
        if not default_model.strip():
            raise ValueError("default_model must not be empty")
        self.provider = provider
        self.default_model = default_model

    async def run(self, spec: AgentSpec, task: AgentTask) -> AgentResult:
        if task.assigned_to != spec.name:
            raise ValueError(
                f"Task is assigned to {task.assigned_to!r}, not {spec.name!r}"
            )
        prompt = json.dumps(
            {"task": task.description, "context": task.context},
            ensure_ascii=False,
            default=str,
        )
        content = await self.provider.complete(
            model=spec.model or self.default_model,
            system=spec.system_prompt,
            prompt=prompt,
        )
        return AgentResult(
            task_id=task.id,
            agent_name=spec.name,
            content=content,
        )


class AgentOrchestrator:
    """In-process registry and dispatcher; persistence/queues come in later phases."""

    def __init__(self, runtime: AgentRuntime) -> None:
        self.runtime = runtime
        self._agents: dict[str, AgentSpec] = {}

    def register(self, spec: AgentSpec) -> None:
        if spec.name in self._agents:
            raise ValueError(f"Agent {spec.name!r} is already registered")
        self._agents[spec.name] = spec

    @property
    def agents(self) -> tuple[AgentSpec, ...]:
        return tuple(self._agents.values())

    async def dispatch(self, task: AgentTask) -> AgentResult:
        spec = self._agents.get(task.assigned_to)
        if spec is None:
            raise AgentError(f"No agent registered as {task.assigned_to!r}")
        return await self.runtime.run(spec, task)


__all__ = [
    "AgentError",
    "AgentOrchestrator",
    "AgentResult",
    "AgentRuntime",
    "AgentSpec",
    "AgentTask",
    "ModelError",
    "ModelProvider",
    "StreamingModelProvider",
    "ModelRouter",
    "NativeModelProvider",
    "OllamaProvider",
]
