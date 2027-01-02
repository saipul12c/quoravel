"""Bounded supervisor-to-specialist delegation contracts for QAE.

This module adds coordination above AgentOrchestrator without replacing its
registry, provider routing, or execution behavior. Context is JSON-only and
copied per delegation so specialists cannot share mutable task state.
"""
from __future__ import annotations

import asyncio
import json
import math
from collections.abc import Mapping, Sequence
from dataclasses import dataclass, field
from types import MappingProxyType
from typing import Any, Literal

from qae import AgentError, AgentOrchestrator, AgentResult, AgentTask

AgentRoleName = Literal["supervisor", "specialist"]
OutcomeStatus = Literal["completed", "failed"]


class CoordinationError(AgentError):
    """Raised when a delegation violates coordination contracts."""


def _json_copy(value: Any, *, label: str) -> Any:
    """Validate a JSON value and return an isolated copy."""
    def validate(item: Any, path: str) -> None:
        if item is None or isinstance(item, (str, bool, int)):
            return
        if isinstance(item, float):
            if not math.isfinite(item):
                raise CoordinationError(f"{label} contains a non-finite number at {path}")
            return
        if isinstance(item, (list, tuple)):
            for index, child in enumerate(item):
                validate(child, f"{path}[{index}]")
            return
        if isinstance(item, Mapping):
            for key, child in item.items():
                if not isinstance(key, str):
                    raise CoordinationError(f"{label} keys must be strings at {path}")
                validate(child, f"{path}.{key}")
            return
        raise CoordinationError(f"{label} contains a non-JSON value at {path}")

    validate(value, "$")
    try:
        return json.loads(json.dumps(_thaw_json(value), allow_nan=False))
    except (TypeError, ValueError) as error:
        raise CoordinationError(f"{label} must be JSON serializable") from error


def _freeze_json(value: Any) -> Any:
    if isinstance(value, dict):
        return MappingProxyType({key: _freeze_json(item) for key, item in value.items()})
    if isinstance(value, list):
        return tuple(_freeze_json(item) for item in value)
    return value


def _thaw_json(value: Any) -> Any:
    if isinstance(value, Mapping):
        return {key: _thaw_json(item) for key, item in value.items()}
    if isinstance(value, (list, tuple)):
        return [_thaw_json(item) for item in value]
    return value


def _reject_duplicate_keys(pairs: list[tuple[str, Any]]) -> dict[str, Any]:
    result: dict[str, Any] = {}
    for key, value in pairs:
        if key in result:
            raise CoordinationError(f"duplicate JSON field: {key}")
        result[key] = value
    return result


@dataclass(frozen=True, slots=True)
class AgentProfile:
    agent_name: str
    role: AgentRoleName
    capabilities: tuple[str, ...] = ()
    priority: int = 0

    def __post_init__(self) -> None:
        if not isinstance(self.agent_name, str) or not self.agent_name.strip():
            raise CoordinationError("profile agent_name must be a non-empty string")
        if self.role not in ("supervisor", "specialist"):
            raise CoordinationError("profile role must be supervisor or specialist")
        if isinstance(self.capabilities, (str, bytes)):
            raise CoordinationError("profile capabilities must be a sequence of strings")
        capabilities = tuple(self.capabilities)
        if any(not isinstance(item, str) or not item.strip() for item in capabilities):
            raise CoordinationError("profile capabilities must be non-empty strings")
        if len(set(capabilities)) != len(capabilities):
            raise CoordinationError("profile capabilities must be unique")
        if isinstance(self.priority, bool) or not isinstance(self.priority, int):
            raise CoordinationError("profile priority must be an integer")
        object.__setattr__(self, "capabilities", capabilities)


@dataclass(frozen=True, slots=True)
class DelegationEnvelope:
    delegation_id: str
    correlation_id: str
    parent_task_id: str
    task_id: str
    assigned_to: str
    description: str
    context: Mapping[str, Any] = field(default_factory=dict)
    depth: int = 1
    timeout_seconds: float | None = None
    required_capabilities: tuple[str, ...] = ()
    depends_on: tuple[str, ...] = ()

    SCHEMA_VERSION = 1

    def __post_init__(self) -> None:
        for name in (
            "delegation_id", "correlation_id", "parent_task_id",
            "task_id", "assigned_to", "description",
        ):
            value = getattr(self, name)
            if not isinstance(value, str) or not value.strip():
                raise CoordinationError(f"{name} must be a non-empty string")
        if isinstance(self.depth, bool) or not isinstance(self.depth, int) or self.depth < 1:
            raise CoordinationError("delegation depth must be a positive integer")
        if self.timeout_seconds is not None and (
            isinstance(self.timeout_seconds, bool)
            or not isinstance(self.timeout_seconds, (int, float))
            or not math.isfinite(float(self.timeout_seconds))
            or self.timeout_seconds <= 0
        ):
            raise CoordinationError("delegation timeout_seconds must be finite and positive")
        if isinstance(self.required_capabilities, (str, bytes)):
            raise CoordinationError("required_capabilities must be a sequence of strings")
        capabilities = tuple(self.required_capabilities)
        if any(not isinstance(item, str) or not item.strip() for item in capabilities):
            raise CoordinationError("required_capabilities must contain non-empty strings")
        if len(set(capabilities)) != len(capabilities):
            raise CoordinationError("required_capabilities must be unique")
        object.__setattr__(self, "required_capabilities", capabilities)
        if isinstance(self.depends_on, (str, bytes)):
            raise CoordinationError("depends_on must be a sequence of delegation IDs")
        dependencies = tuple(self.depends_on)
        if any(not isinstance(item, str) or not item.strip() for item in dependencies):
            raise CoordinationError("depends_on must contain non-empty delegation IDs")
        if len(set(dependencies)) != len(dependencies):
            raise CoordinationError("depends_on entries must be unique")
        if self.delegation_id in dependencies:
            raise CoordinationError("a delegation cannot depend on itself")
        object.__setattr__(self, "depends_on", dependencies)
        if not isinstance(self.context, Mapping):
            raise CoordinationError("delegation context must be a mapping")
        copied = _json_copy(dict(self.context), label="delegation context")
        object.__setattr__(self, "context", _freeze_json(copied))

    def to_dict(self) -> dict[str, Any]:
        return {
            "schema_version": self.SCHEMA_VERSION,
            "delegation_id": self.delegation_id,
            "correlation_id": self.correlation_id,
            "parent_task_id": self.parent_task_id,
            "task_id": self.task_id,
            "assigned_to": self.assigned_to,
            "description": self.description,
            "context": _thaw_json(self.context),
            "depth": self.depth,
            "timeout_seconds": self.timeout_seconds,
            "required_capabilities": list(self.required_capabilities),
            "depends_on": list(self.depends_on),
        }

    def to_json(self) -> str:
        return json.dumps(self.to_dict(), sort_keys=True, separators=(",", ":"), allow_nan=False)

    @classmethod
    def from_json(cls, raw: str) -> DelegationEnvelope:
        if not isinstance(raw, str):
            raise CoordinationError("delegation JSON must be a string")
        try:
            data = json.loads(raw, object_pairs_hook=_reject_duplicate_keys)
        except (json.JSONDecodeError, TypeError) as error:
            raise CoordinationError("invalid delegation JSON") from error
        if not isinstance(data, dict):
            raise CoordinationError("delegation JSON must be an object")
        required = {
            "schema_version", "delegation_id", "correlation_id", "parent_task_id",
            "task_id", "assigned_to", "description", "context", "depth",
        }
        allowed = required | {"timeout_seconds", "required_capabilities", "depends_on"}
        if not required.issubset(data) or not set(data).issubset(allowed):
            raise CoordinationError("delegation JSON has missing or unknown fields")
        if (
            isinstance(data["schema_version"], bool)
            or not isinstance(data["schema_version"], int)
            or data["schema_version"] != cls.SCHEMA_VERSION
        ):
            raise CoordinationError("unsupported delegation schema version")
        if not isinstance(data["context"], dict):
            raise CoordinationError("delegation context must be an object")
        required_capabilities = data.get("required_capabilities", [])
        if not isinstance(required_capabilities, list):
            raise CoordinationError("required_capabilities must be an array")
        depends_on = data.get("depends_on", [])
        if not isinstance(depends_on, list):
            raise CoordinationError("depends_on must be an array")
        return cls(
            delegation_id=data["delegation_id"],
            correlation_id=data["correlation_id"],
            parent_task_id=data["parent_task_id"],
            task_id=data["task_id"],
            assigned_to=data["assigned_to"],
            description=data["description"],
            context=data["context"],
            depth=data["depth"],
            timeout_seconds=data.get("timeout_seconds"),
            required_capabilities=tuple(required_capabilities),
            depends_on=tuple(depends_on),
        )


@dataclass(frozen=True, slots=True)
class DelegationOutcome:
    envelope: DelegationEnvelope
    status: OutcomeStatus
    result: AgentResult | None = None
    error: str | None = None

    def __post_init__(self) -> None:
        if self.status == "completed":
            if not isinstance(self.result, AgentResult) or self.error is not None:
                raise CoordinationError("completed outcome requires only an AgentResult")
        elif self.status == "failed":
            if self.result is not None or not isinstance(self.error, str) or not self.error:
                raise CoordinationError("failed outcome requires only a non-empty error")
        else:
            raise CoordinationError("unsupported delegation outcome status")


class AgentCoordinator:
    """Execute a bounded batch of specialist delegations in stable input order."""

    def __init__(
        self,
        orchestrator: AgentOrchestrator,
        profiles: Sequence[AgentProfile],
        *,
        max_delegations: int = 16,
        max_total_delegations: int = 64,
        max_depth: int = 4,
        max_concurrency: int = 4,
    ) -> None:
        if not isinstance(orchestrator, AgentOrchestrator):
            raise TypeError("orchestrator must be an AgentOrchestrator")
        for name, value in (
            ("max_delegations", max_delegations),
            ("max_total_delegations", max_total_delegations),
            ("max_depth", max_depth),
            ("max_concurrency", max_concurrency),
        ):
            if isinstance(value, bool) or not isinstance(value, int) or value < 1:
                raise CoordinationError(f"{name} must be a positive integer")
        registered = {agent.name for agent in orchestrator.agents}
        by_name: dict[str, AgentProfile] = {}
        for profile in profiles:
            if not isinstance(profile, AgentProfile):
                raise TypeError("profiles must contain AgentProfile values")
            if profile.agent_name not in registered:
                raise CoordinationError(
                    f"profile references unregistered agent {profile.agent_name!r}"
                )
            if profile.agent_name in by_name:
                raise CoordinationError(f"duplicate profile for {profile.agent_name!r}")
            by_name[profile.agent_name] = profile
        self.orchestrator = orchestrator
        self.profiles = MappingProxyType(dict(by_name))
        self._max_delegations = max_delegations
        self._max_total_delegations = max_total_delegations
        self._delegations_used = 0
        self._seen_delegation_ids: set[str] = set()
        self._seen_task_ids: set[str] = set()
        self._max_depth = max_depth
        self._max_concurrency = max_concurrency

    @property
    def max_delegations(self) -> int:
        return self._max_delegations

    @property
    def max_total_delegations(self) -> int:
        return self._max_total_delegations

    @property
    def delegations_used(self) -> int:
        return self._delegations_used

    @property
    def delegations_remaining(self) -> int:
        return self.max_total_delegations - self.delegations_used

    @property
    def max_depth(self) -> int:
        return self._max_depth

    @property
    def max_concurrency(self) -> int:
        return self._max_concurrency

    def select_specialist(
        self,
        required_capabilities: Sequence[str] = (),
        *,
        preferred_agents: Sequence[str] = (),
        excluded_agents: Sequence[str] = (),
    ) -> str:
        """Choose an eligible specialist deterministically without model-side routing."""
        for label, values in (
            ("required_capabilities", required_capabilities),
            ("preferred_agents", preferred_agents),
            ("excluded_agents", excluded_agents),
        ):
            if isinstance(values, (str, bytes)) or not isinstance(values, Sequence):
                raise CoordinationError(f"{label} must be a sequence of strings")
            if any(not isinstance(value, str) or not value.strip() for value in values):
                raise CoordinationError(f"{label} must contain non-empty strings")
            if len(set(values)) != len(values):
                raise CoordinationError(f"{label} entries must be unique")
        required = set(required_capabilities)
        preferred_rank = {name: index for index, name in enumerate(preferred_agents)}
        excluded = set(excluded_agents)
        eligible = [
            profile for profile in self.profiles.values()
            if profile.role == "specialist"
            and profile.agent_name not in excluded
            and required.issubset(profile.capabilities)
        ]
        if not eligible:
            raise CoordinationError(
                "no registered specialist satisfies the requested capabilities"
            )
        eligible.sort(key=lambda profile: (
            preferred_rank.get(profile.agent_name, len(preferred_rank)),
            -profile.priority,
            profile.agent_name,
        ))
        return eligible[0].agent_name

    def resolve_conflict(
        self,
        results: Sequence[AgentResult],
        *,
        strategy: Literal["first_success", "priority", "consensus"] = "priority",
    ) -> AgentResult:
        """Resolve competing specialist outputs using an explicit deterministic policy."""
        if not isinstance(results, Sequence) or isinstance(results, (str, bytes)):
            raise CoordinationError("results must be a sequence of AgentResult values")
        candidates = tuple(results)
        if not candidates:
            raise CoordinationError("at least one candidate result is required")
        if any(not isinstance(item, AgentResult) for item in candidates):
            raise TypeError("every candidate must be an AgentResult")
        if strategy not in ("first_success", "priority", "consensus"):
            raise CoordinationError("unsupported conflict resolution strategy")
        if any(
            not isinstance(item.task_id, str) or not item.task_id.strip()
            or not isinstance(item.agent_name, str) or not item.agent_name.strip()
            or not isinstance(item.content, str) or not item.content.strip()
            or not isinstance(item.success, bool)
            for item in candidates
        ):
            raise CoordinationError("conflict candidates contain invalid result fields")
        task_ids = {item.task_id for item in candidates}
        if len(task_ids) != 1:
            raise CoordinationError("conflict candidates must share one task_id")
        successful = tuple(item for item in candidates if item.success)
        if not successful:
            raise CoordinationError("no successful specialist result is available")
        agent_names = [item.agent_name for item in successful]
        if len(set(agent_names)) != len(agent_names):
            raise CoordinationError("conflict candidates must come from unique specialists")
        for item in successful:
            profile = self.profiles.get(item.agent_name)
            if profile is None or profile.role != "specialist":
                raise CoordinationError(
                    f"conflict candidate {item.agent_name!r} is not a registered specialist"
                )
        if strategy == "first_success":
            return successful[0]
        if strategy == "consensus":
            normalized = {item.content.strip() for item in successful}
            if len(normalized) != 1:
                raise CoordinationError("specialist outputs do not reach exact-text consensus")
            return min(successful, key=lambda item: item.agent_name)
        return min(
            successful,
            key=lambda item: (-self.profiles[item.agent_name].priority, item.agent_name),
        )

    async def delegate(
        self, envelopes: Sequence[DelegationEnvelope]
    ) -> tuple[DelegationOutcome, ...]:
        if not isinstance(envelopes, Sequence) or isinstance(envelopes, (str, bytes)):
            raise TypeError("envelopes must be a sequence")
        batch = tuple(envelopes)
        if not batch:
            return ()
        if len(batch) > self.max_delegations:
            raise CoordinationError("delegation batch exceeds max_delegations")
        if any(not isinstance(item, DelegationEnvelope) for item in batch):
            raise TypeError("every delegation must be a DelegationEnvelope")
        if len({item.delegation_id for item in batch}) != len(batch):
            raise CoordinationError("delegation IDs must be unique within a batch")
        if any(item.delegation_id in self._seen_delegation_ids for item in batch):
            raise CoordinationError("delegation IDs must be unique within this coordinator run")
        if len({item.task_id for item in batch}) != len(batch):
            raise CoordinationError("task IDs must be unique within a batch")
        if any(item.task_id in self._seen_task_ids for item in batch):
            raise CoordinationError("task IDs must be unique within this coordinator run")
        if len(batch) > self.delegations_remaining:
            raise CoordinationError("run-wide max_total_delegations budget exhausted")
        correlations = {item.correlation_id for item in batch}
        if len(correlations) != 1:
            raise CoordinationError("one delegation batch must share a correlation_id")
        parents = {item.parent_task_id for item in batch}
        if len(parents) != 1:
            raise CoordinationError("one delegation batch must share a parent_task_id")
        for item in batch:
            if item.depth > self.max_depth:
                raise CoordinationError("delegation depth exceeds max_depth")
            profile = self.profiles.get(item.assigned_to)
            if profile is None or profile.role != "specialist":
                raise CoordinationError(
                    f"target {item.assigned_to!r} is not a registered specialist"
                )
            missing = set(item.required_capabilities) - set(profile.capabilities)
            if missing:
                raise CoordinationError(
                    f"target {item.assigned_to!r} lacks required capabilities: "
                    + ", ".join(sorted(missing))
                )

        # Reserve synchronously before the first await so concurrent callers cannot
        # oversubscribe the run-wide budget.
        self._delegations_used += len(batch)
        self._seen_delegation_ids.update(item.delegation_id for item in batch)
        self._seen_task_ids.update(item.task_id for item in batch)
        semaphore = asyncio.Semaphore(self.max_concurrency)

        async def execute(envelope: DelegationEnvelope) -> DelegationOutcome:
            async with semaphore:
                try:
                    isolated_context = _json_copy(
                        dict(envelope.context), label="delegation context"
                    )
                    task = AgentTask(
                        id=envelope.task_id,
                        description=envelope.description,
                        assigned_to=envelope.assigned_to,
                        context=isolated_context,
                    )
                    if envelope.timeout_seconds is None:
                        result = await self.orchestrator.dispatch(task)
                    else:
                        deadline = asyncio.timeout(envelope.timeout_seconds)
                        try:
                            async with deadline:
                                result = await self.orchestrator.dispatch(task)
                        except TimeoutError:
                            if deadline.expired():
                                return DelegationOutcome(
                                    envelope,
                                    "failed",
                                    error=(
                                        "TimeoutError: delegation exceeded "
                                        f"{envelope.timeout_seconds} seconds"
                                    ),
                                )
                            raise
                    return DelegationOutcome(envelope, "completed", result=result)
                except asyncio.CancelledError:
                    raise
                except Exception as error:
                    return DelegationOutcome(
                        envelope, "failed",
                        error=f"{type(error).__name__}: {error}",
                    )

        # gather preserves input order while the semaphore bounds active work.
        return tuple(await asyncio.gather(*(execute(item) for item in batch)))


    async def delegate_waves(
        self, envelopes: Sequence[DelegationEnvelope]
    ) -> tuple[DelegationOutcome, ...]:
        """Execute a DAG in dependency waves; failed prerequisites block dependents."""
        batch = tuple(envelopes)
        if not batch:
            return ()
        if any(not isinstance(item, DelegationEnvelope) for item in batch):
            raise TypeError("every delegation must be a DelegationEnvelope")
        if len(batch) > self.max_delegations:
            raise CoordinationError("delegation batch exceeds max_delegations")
        if len(batch) > self.delegations_remaining:
            raise CoordinationError("run-wide max_total_delegations budget exhausted")
        by_id = {item.delegation_id: item for item in batch}
        if len(by_id) != len(batch):
            raise CoordinationError("delegation IDs must be unique within a batch")
        if any(item.delegation_id in self._seen_delegation_ids for item in batch):
            raise CoordinationError("delegation IDs must be unique within this coordinator run")
        if len({item.task_id for item in batch}) != len(batch):
            raise CoordinationError("task IDs must be unique within a batch")
        if any(item.task_id in self._seen_task_ids for item in batch):
            raise CoordinationError("task IDs must be unique within this coordinator run")
        if len({item.correlation_id for item in batch}) != 1:
            raise CoordinationError("one delegation batch must share a correlation_id")
        if len({item.parent_task_id for item in batch}) != 1:
            raise CoordinationError("one delegation batch must share a parent_task_id")
        for item in batch:
            if item.depth > self.max_depth:
                raise CoordinationError("delegation depth exceeds max_depth")
            profile = self.profiles.get(item.assigned_to)
            if profile is None or profile.role != "specialist":
                raise CoordinationError(
                    f"target {item.assigned_to!r} is not a registered specialist"
                )
            missing_capabilities = set(item.required_capabilities) - set(profile.capabilities)
            if missing_capabilities:
                raise CoordinationError(
                    f"target {item.assigned_to!r} lacks required capabilities: "
                    + ", ".join(sorted(missing_capabilities))
                )
            missing = set(item.depends_on) - set(by_id)
            if missing:
                raise CoordinationError(
                    "delegation dependencies reference unknown IDs: "
                    + ", ".join(sorted(missing))
                )
        pending = set(by_id)
        completed: dict[str, DelegationOutcome] = {}
        ordered: list[DelegationOutcome] = []
        while pending:
            ready = [
                item for item in batch
                if item.delegation_id in pending
                and all(dep in completed for dep in item.depends_on)
            ]
            if not ready:
                raise CoordinationError("delegation dependency graph contains a cycle")
            runnable = []
            for item in ready:
                failed = [
                    dep for dep in item.depends_on
                    if completed[dep].status != "completed"
                ]
                if failed:
                    outcome = DelegationOutcome(
                        item, "failed",
                        error="DependencyFailed: " + ", ".join(failed),
                    )
                    completed[item.delegation_id] = outcome
                    ordered.append(outcome)
                    pending.remove(item.delegation_id)
                else:
                    runnable.append(item)
            if runnable:
                outcomes = await self.delegate(tuple(runnable))
                for outcome in outcomes:
                    completed[outcome.envelope.delegation_id] = outcome
                    ordered.append(outcome)
                    pending.remove(outcome.envelope.delegation_id)
        result_by_id = {item.envelope.delegation_id: item for item in ordered}
        return tuple(result_by_id[item.delegation_id] for item in batch)


__all__ = [
    "AgentCoordinator",
    "AgentProfile",
    "CoordinationError",
    "DelegationEnvelope",
    "DelegationOutcome",
]
