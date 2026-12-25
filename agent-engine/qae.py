"""Quoravel Agent Engine (QAE) — safe, local-first agent runtime foundation.

This first vertical slice deliberately supports planning and text inference only.
It does not execute shell commands or arbitrary model-generated code.
"""
from __future__ import annotations

import asyncio
import json
import urllib.error
import urllib.request
from dataclasses import dataclass, field
from typing import Any, Protocol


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
    "ModelRouter",
    "OllamaProvider",
]
