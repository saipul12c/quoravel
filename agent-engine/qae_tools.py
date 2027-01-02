"""Deny-by-default, scoped tool invocation boundary for the QAE host.

This module deliberately adapts explicitly registered callables. It does not
load plugins, evaluate model output, spawn processes, or execute generated code.
"""
from __future__ import annotations

import asyncio
import hashlib
import inspect
import json
import math
import secrets
import time
from collections import defaultdict
from collections.abc import Awaitable, Callable, Mapping
from dataclasses import dataclass, field
from types import MappingProxyType
from typing import Any, Protocol


class ToolSecurityError(RuntimeError):
    """Base class for fail-closed tool invocation errors."""


class ToolDeniedError(ToolSecurityError):
    """The caller does not have an exact matching capability grant."""


class ToolApprovalError(ToolSecurityError):
    """A required approval is missing, expired, altered, or already consumed."""


class ToolSchemaError(ToolSecurityError):
    """Tool input or output does not satisfy its declared JSON contract."""


class ToolAuditError(ToolSecurityError):
    """The mandatory audit sink could not durably record an event."""


@dataclass(frozen=True, slots=True)
class ToolIdentity:
    tenant_id: str
    agent_id: str
    goal_id: str
    run_id: str

    def __post_init__(self) -> None:
        for name in ("tenant_id", "agent_id", "goal_id", "run_id"):
            value = getattr(self, name)
            if not isinstance(value, str) or not value.strip():
                raise ValueError(f"{name} must be a non-empty string")


@dataclass(frozen=True, slots=True)
class ToolGrant:
    identity: ToolIdentity
    tool_name: str
    capabilities: frozenset[str]

    def __post_init__(self) -> None:
        if not isinstance(self.identity, ToolIdentity):
            raise TypeError("grant identity must be ToolIdentity")
        if not isinstance(self.tool_name, str) or not self.tool_name.strip():
            raise ValueError("grant tool_name must be a non-empty string")
        capabilities = frozenset(self.capabilities)
        if not capabilities or any(not isinstance(x, str) or not x.strip() for x in capabilities):
            raise ValueError("grant capabilities must contain non-empty strings")
        object.__setattr__(self, "capabilities", capabilities)


@dataclass(frozen=True, slots=True)
class ToolApproval:
    approval_id: str
    identity: ToolIdentity
    tool_name: str
    arguments_sha256: str
    expires_at: float


@dataclass(frozen=True, slots=True)
class ToolAuditEvent:
    action: str
    identity: ToolIdentity
    tool_name: str
    arguments_sha256: str
    status: str
    occurred_at: float
    detail: str | None = None


class ToolAuditSink(Protocol):
    async def record(self, event: ToolAuditEvent) -> None: ...


ToolHandler = Callable[[Mapping[str, Any]], Awaitable[Any] | Any]


@dataclass(frozen=True, slots=True)
class ToolDefinition:
    name: str
    capability: str
    input_schema: Mapping[str, Any]
    handler: ToolHandler
    output_schema: Mapping[str, Any] | None = None
    requires_approval: bool = False
    timeout_seconds: float = 10.0
    max_concurrency: int = 4
    max_calls_per_run: int = 20

    def __post_init__(self) -> None:
        if not isinstance(self.name, str) or not self.name.strip():
            raise ValueError("tool name must be a non-empty string")
        if not isinstance(self.capability, str) or not self.capability.strip():
            raise ValueError("tool capability must be a non-empty string")
        if not callable(self.handler) or not inspect.iscoroutinefunction(self.handler):
            raise TypeError(
                "tool handler must be async so timeout and cancellation are enforceable"
            )
        if not isinstance(self.input_schema, Mapping):
            raise TypeError("input_schema must be a mapping")
        if self.output_schema is not None and not isinstance(self.output_schema, Mapping):
            raise TypeError("output_schema must be a mapping")
        _canonical_json(dict(self.input_schema))
        object.__setattr__(self, "input_schema", _freeze_schema(self.input_schema))
        if self.output_schema is not None:
            _canonical_json(dict(self.output_schema))
            object.__setattr__(self, "output_schema", _freeze_schema(self.output_schema))
        if not isinstance(self.requires_approval, bool):
            raise TypeError("requires_approval must be a boolean")
        invalid_timeout = (
            isinstance(self.timeout_seconds, bool)
            or not isinstance(self.timeout_seconds, (int, float))
            or not math.isfinite(float(self.timeout_seconds))
            or self.timeout_seconds <= 0
        )
        if invalid_timeout:
            raise ValueError("timeout_seconds must be finite and positive")
        for name in ("max_concurrency", "max_calls_per_run"):
            value = getattr(self, name)
            if isinstance(value, bool) or not isinstance(value, int) or value < 1:
                raise ValueError(f"{name} must be a positive integer")



def _freeze_schema(value: Any) -> Any:
    """Copy a JSON schema into recursively immutable containers."""
    if isinstance(value, Mapping):
        return MappingProxyType(
            {key: _freeze_schema(item) for key, item in value.items()}
        )
    if isinstance(value, (list, tuple)):
        return tuple(_freeze_schema(item) for item in value)
    return value


def _canonical_json(value: Any) -> str:
    try:
        return json.dumps(
            value,
            ensure_ascii=False,
            allow_nan=False,
            sort_keys=True,
            separators=(",", ":"),
        )
    except (TypeError, ValueError) as error:
        raise ToolSchemaError("tool arguments/results must be finite JSON values") from error


def _matches_type(value: Any, expected: str) -> bool:
    return {
        "object": isinstance(value, dict),
        "array": isinstance(value, list),
        "string": isinstance(value, str),
        "integer": isinstance(value, int) and not isinstance(value, bool),
        "number": (
            isinstance(value, (int, float))
            and not isinstance(value, bool)
            and math.isfinite(float(value))
        ),
        "boolean": isinstance(value, bool),
        "null": value is None,
    }.get(expected, False)


def validate_json_schema(value: Any, schema: Mapping[str, Any], *, label: str = "value") -> None:
    """Validate a deliberately small, deterministic JSON Schema subset."""
    if not isinstance(schema, Mapping):
        raise ToolSchemaError(f"{label} schema must be an object")
    expected = schema.get("type")
    if expected is not None:
        types = expected if isinstance(expected, (list, tuple)) else [expected]
        invalid_types = (
            not types
            or any(not isinstance(item, str) for item in types)
            or not any(_matches_type(value, item) for item in types)
        )
        if invalid_types:
            raise ToolSchemaError(f"{label} has the wrong type")
    if "enum" in schema and value not in schema["enum"]:
        raise ToolSchemaError(f"{label} is not an allowed enum value")
    if isinstance(value, dict):
        properties = schema.get("properties", {})
        required = schema.get("required", [])
        if not isinstance(properties, Mapping) or not isinstance(required, (list, tuple)):
            raise ToolSchemaError(f"{label} schema properties/required are invalid")
        missing = [key for key in required if key not in value]
        if missing:
            raise ToolSchemaError(f"{label} is missing required field(s): {', '.join(missing)}")
        if schema.get("additionalProperties", True) is False:
            extras = set(value) - set(properties)
            if extras:
                extra_names = ", ".join(sorted(extras))
                raise ToolSchemaError(
                    f"{label} contains unknown field(s): {extra_names}"
                )
        for key, item in value.items():
            if key in properties:
                validate_json_schema(item, properties[key], label=f"{label}.{key}")
    if isinstance(value, list) and isinstance(schema.get("items"), Mapping):
        for index, item in enumerate(value):
            validate_json_schema(item, schema["items"], label=f"{label}[{index}]")
    if isinstance(value, str):
        if "minLength" in schema and len(value) < schema["minLength"]:
            raise ToolSchemaError(f"{label} is shorter than minLength")
        if "maxLength" in schema and len(value) > schema["maxLength"]:
            raise ToolSchemaError(f"{label} is longer than maxLength")
    if isinstance(value, (int, float)) and not isinstance(value, bool):
        if "minimum" in schema and value < schema["minimum"]:
            raise ToolSchemaError(f"{label} is below minimum")
        if "maximum" in schema and value > schema["maximum"]:
            raise ToolSchemaError(f"{label} is above maximum")


@dataclass(slots=True)
class PermissionedToolHost:
    """Invoke only explicitly registered tools with exact scoped grants."""

    grants: tuple[ToolGrant, ...]
    audit_sink: ToolAuditSink
    tools: tuple[ToolDefinition, ...] = ()
    approval_ttl_seconds: float = 120.0
    clock: Callable[[], float] = time.time
    _approvals: dict[str, ToolApproval] = field(default_factory=dict, init=False, repr=False)
    _consumed_approvals: set[str] = field(default_factory=set, init=False, repr=False)
    _calls: dict[tuple[ToolIdentity, str], int] = field(
        default_factory=lambda: defaultdict(int), init=False, repr=False
    )
    _semaphores: dict[str, asyncio.Semaphore] = field(default_factory=dict, init=False, repr=False)
    _lock: asyncio.Lock = field(default_factory=asyncio.Lock, init=False, repr=False)

    def __post_init__(self) -> None:
        if not inspect.iscoroutinefunction(getattr(self.audit_sink, "record", None)):
            raise TypeError("audit_sink must implement async record(event)")
        invalid_ttl = (
            isinstance(self.approval_ttl_seconds, bool)
            or not isinstance(self.approval_ttl_seconds, (int, float))
            or not math.isfinite(float(self.approval_ttl_seconds))
            or self.approval_ttl_seconds <= 0
        )
        if invalid_ttl:
            raise ValueError("approval_ttl_seconds must be finite and positive")
        names = [tool.name for tool in self.tools]
        if len(names) != len(set(names)):
            raise ValueError("tool names must be unique")
        self._semaphores = {
            tool.name: asyncio.Semaphore(tool.max_concurrency)
            for tool in self.tools
        }

    def _tool(self, name: str) -> ToolDefinition:
        for tool in self.tools:
            if tool.name == name:
                return tool
        raise ToolDeniedError("tool is not registered")

    def _has_grant(self, identity: ToolIdentity, tool: ToolDefinition) -> bool:
        return any(
            grant.identity == identity
            and grant.tool_name == tool.name
            and tool.capability in grant.capabilities
            for grant in self.grants
        )

    async def _audit(self, event: ToolAuditEvent) -> None:
        try:
            result = self.audit_sink.record(event)
            if not hasattr(result, "__await__"):
                raise TypeError("audit sink record() must be async")
            await result
        except Exception as error:
            raise ToolAuditError("mandatory tool audit write failed; invocation stopped") from error

    async def issue_approval(
        self, identity: ToolIdentity, tool_name: str, arguments: Mapping[str, Any],
        *, approved: bool, ttl_seconds: float | None = None,
    ) -> ToolApproval:
        """Mint a one-use approval bound to the exact identity, tool and arguments."""
        if not approved:
            raise ToolApprovalError("approval was denied")
        tool = self._tool(tool_name)
        if not tool.requires_approval:
            raise ToolApprovalError("tool does not require an approval token")
        validate_json_schema(dict(arguments), tool.input_schema, label="tool arguments")
        ttl = self.approval_ttl_seconds if ttl_seconds is None else ttl_seconds
        invalid_ttl = (
            isinstance(ttl, bool)
            or not isinstance(ttl, (int, float))
            or not math.isfinite(float(ttl))
            or ttl <= 0
        )
        if invalid_ttl:
            raise ValueError("approval TTL must be finite and positive")
        token = ToolApproval(
            approval_id=secrets.token_urlsafe(24), identity=identity, tool_name=tool.name,
            arguments_sha256=hashlib.sha256(_canonical_json(dict(arguments)).encode()).hexdigest(),
            expires_at=self.clock() + min(float(ttl), self.approval_ttl_seconds),
        )
        async with self._lock:
            self._approvals[token.approval_id] = token
        return token

    async def invoke(
        self, identity: ToolIdentity, tool_name: str, arguments: Mapping[str, Any],
        *, capabilities: frozenset[str] = frozenset(),
        approval: ToolApproval | None = None,
    ) -> Any:
        if not isinstance(identity, ToolIdentity):
            raise ToolDeniedError("missing or invalid caller identity")
        tool = self._tool(tool_name)
        payload = dict(arguments) if isinstance(arguments, Mapping) else arguments
        fingerprint = hashlib.sha256(_canonical_json(payload).encode()).hexdigest()
        if not self._has_grant(identity, tool) or tool.capability not in capabilities:
            await self._audit(
                ToolAuditEvent(
                    "invoke", identity, tool.name, fingerprint, "denied",
                    self.clock(), "missing exact grant/capability"
                )
            )
            raise ToolDeniedError(
                "invocation denied: exact scoped grant and capability are required"
            )
        try:
            validate_json_schema(payload, tool.input_schema, label="tool arguments")
        except ToolSchemaError as error:
            await self._audit(
                ToolAuditEvent(
                    "invoke", identity, tool.name, fingerprint, "invalid",
                    self.clock(), str(error)
                )
            )
            raise
        if tool.requires_approval:
            async with self._lock:
                stored = (
                    self._approvals.get(approval.approval_id)
                    if isinstance(approval, ToolApproval)
                    else None
                )
                approval_valid = (
                    stored is not None and stored == approval
                    and approval.approval_id not in self._consumed_approvals
                    and approval.identity == identity and approval.tool_name == tool.name
                    and approval.arguments_sha256 == fingerprint
                    and approval.expires_at > self.clock()
                )
                if approval_valid:
                    self._consumed_approvals.add(approval.approval_id)
                    self._approvals.pop(approval.approval_id, None)
            if not approval_valid:
                await self._audit(
                    ToolAuditEvent(
                        "invoke", identity, tool.name, fingerprint,
                        "approval_denied", self.clock(),
                        "approval missing, expired, replayed, or mismatched"
                    )
                )
                raise ToolApprovalError(
                    "a valid, unused approval bound to this exact invocation is required"
                )
        key = (identity, tool.name)
        async with self._lock:
            quota_available = self._calls[key] < tool.max_calls_per_run
            if quota_available:
                self._calls[key] += 1
        if not quota_available:
            await self._audit(
                ToolAuditEvent(
                    "invoke", identity, tool.name, fingerprint,
                    "quota_denied", self.clock(), "per-run call quota exhausted"
                )
            )
            raise ToolDeniedError("per-run tool call quota exhausted")
        await self._audit(
            ToolAuditEvent(
                "invoke", identity, tool.name, fingerprint, "started", self.clock()
            )
        )
        try:
            async with asyncio.timeout(tool.timeout_seconds):
                async with self._semaphores[tool.name]:
                    result = tool.handler(payload)
                    if hasattr(result, "__await__"):
                        result = await result
            if tool.output_schema is not None:
                validate_json_schema(result, tool.output_schema, label="tool result")
            _canonical_json(result)
        except TimeoutError:
            await self._audit(
                ToolAuditEvent(
                    "invoke", identity, tool.name, fingerprint, "timeout", self.clock()
                )
            )
            raise
        except asyncio.CancelledError:
            await self._audit(
                ToolAuditEvent(
                    "invoke", identity, tool.name, fingerprint, "cancelled", self.clock()
                )
            )
            raise
        except Exception as error:
            await self._audit(
                ToolAuditEvent(
                    "invoke", identity, tool.name, fingerprint, "failed",
                    self.clock(), type(error).__name__
                )
            )
            raise
        await self._audit(
            ToolAuditEvent(
                "invoke", identity, tool.name, fingerprint, "completed", self.clock()
            )
        )
        return result
