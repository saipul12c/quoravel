from __future__ import annotations

import asyncio

import pytest

from qae_tools import (
    PermissionedToolHost,
    ToolApprovalError,
    ToolAuditError,
    ToolDefinition,
    ToolDeniedError,
    ToolGrant,
    ToolIdentity,
    ToolSchemaError,
)


class Audit:
    def __init__(self):
        self.events = []
        self.fail = False

    async def record(self, event):
        if self.fail:
            raise OSError("audit unavailable")
        self.events.append(event)


def setup_host(handler, *, approval=False, timeout=1.0, quota=10, clock=None, audit=None):
    identity = ToolIdentity("tenant-a", "agent-a", "goal-a", "run-a")
    tool = ToolDefinition(
        name="lookup",
        capability="records:read",
        input_schema={
            "type": "object",
            "required": ["key"],
            "properties": {"key": {"type": "string", "minLength": 1}},
            "additionalProperties": False,
        },
        output_schema={"type": "object", "required": ["value"]},
        handler=handler,
        requires_approval=approval,
        timeout_seconds=timeout,
        max_concurrency=2,
        max_calls_per_run=quota,
    )
    sink = audit or Audit()
    host = PermissionedToolHost(
        grants=(ToolGrant(identity, "lookup", frozenset({"records:read"})),),
        audit_sink=sink,
        tools=(tool,),
        clock=clock or __import__("time").time,
    )
    return host, identity, sink


@pytest.mark.asyncio
async def test_exact_identity_and_capability_are_required():
    calls = []
    async def handler(args):
        calls.append(args)
        return {"value": args["key"]}

    host, identity, audit = setup_host(handler)
    result = await host.invoke(
        identity, "lookup", {"key": "ok"},
        capabilities=frozenset({"records:read"}),
    )
    assert result == {"value": "ok"}
    assert len(calls) == 1

    for other in (
        ToolIdentity("tenant-b", "agent-a", "goal-a", "run-a"),
        ToolIdentity("tenant-a", "agent-b", "goal-a", "run-a"),
        ToolIdentity("tenant-a", "agent-a", "goal-b", "run-a"),
        ToolIdentity("tenant-a", "agent-a", "goal-a", "run-b"),
    ):
        with pytest.raises(ToolDeniedError):
            await host.invoke(
                other, "lookup", {"key": "blocked"},
                capabilities=frozenset({"records:read"}),
            )
    with pytest.raises(ToolDeniedError):
        await host.invoke(identity, "lookup", {"key": "blocked"})
    assert len(calls) == 1
    assert sum(event.status == "denied" for event in audit.events) == 5


@pytest.mark.asyncio
async def test_unregistered_tool_is_denied():
    async def handler(args):
        return {"value": "never"}

    host, identity, _ = setup_host(handler)
    with pytest.raises(ToolDeniedError):
        await host.invoke(
            identity, "shell", {"command": "echo unsafe"},
            capabilities=frozenset({"shell"}),
        )


@pytest.mark.asyncio
async def test_input_schema_rejects_missing_unknown_and_wrong_type():
    calls = []
    async def handler(args):
        calls.append(args)
        return {"value": "ok"}

    host, identity, audit = setup_host(handler)
    for payload in ({}, {"key": "ok", "extra": 1}, {"key": 3}, {"key": ""}):
        with pytest.raises(ToolSchemaError):
            await host.invoke(identity, "lookup", payload, capabilities=frozenset({"records:read"}))
    assert calls == []
    assert all(event.status == "invalid" for event in audit.events)


@pytest.mark.asyncio
async def test_output_schema_is_checked_before_success_is_reported():
    async def handler(args):
        return {"unexpected": True}

    host, identity, audit = setup_host(handler)
    with pytest.raises(ToolSchemaError):
        await host.invoke(
            identity, "lookup", {"key": "x"},
            capabilities=frozenset({"records:read"}),
        )
    assert audit.events[-1].status == "failed"


@pytest.mark.asyncio
async def test_approval_is_bound_to_exact_identity_tool_and_arguments():
    calls = []
    async def handler(args):
        calls.append(args)
        return {"value": args["key"]}

    host, identity, _ = setup_host(handler, approval=True)
    approval = await host.issue_approval(identity, "lookup", {"key": "approved"}, approved=True)
    with pytest.raises(ToolApprovalError):
        await host.invoke(
            identity, "lookup", {"key": "tampered"},
            capabilities=frozenset({"records:read"}), approval=approval,
        )
    assert calls == []

    fresh = await host.issue_approval(identity, "lookup", {"key": "approved"}, approved=True)
    result = await host.invoke(
        identity, "lookup", {"key": "approved"},
        capabilities=frozenset({"records:read"}), approval=fresh,
    )
    assert result == {"value": "approved"}
    with pytest.raises(ToolApprovalError):
        await host.invoke(
            identity, "lookup", {"key": "approved"},
            capabilities=frozenset({"records:read"}), approval=fresh,
        )
    assert len(calls) == 1


@pytest.mark.asyncio
async def test_approval_expiry_is_enforced():
    now = [100.0]
    async def handler(args):
        return {"value": "ok"}

    host, identity, _ = setup_host(handler, approval=True, clock=lambda: now[0])
    approval = await host.issue_approval(
        identity, "lookup", {"key": "x"}, approved=True, ttl_seconds=1
    )
    now[0] = 102.0
    with pytest.raises(ToolApprovalError):
        await host.invoke(
            identity, "lookup", {"key": "x"},
            capabilities=frozenset({"records:read"}), approval=approval,
        )


@pytest.mark.asyncio
async def test_audit_failure_fails_closed_before_handler():
    calls = []
    async def handler(args):
        calls.append(args)
        return {"value": "ok"}

    audit = Audit()
    host, identity, _ = setup_host(handler, audit=audit)
    audit.fail = True
    with pytest.raises(ToolAuditError):
        await host.invoke(
            identity, "lookup", {"key": "x"},
            capabilities=frozenset({"records:read"}),
        )
    assert calls == []


@pytest.mark.asyncio
async def test_timeout_is_bounded_and_audited():
    async def handler(args):
        await asyncio.sleep(0.2)
        return {"value": "late"}

    host, identity, audit = setup_host(handler, timeout=0.01)
    with pytest.raises(TimeoutError):
        await host.invoke(
            identity, "lookup", {"key": "x"},
            capabilities=frozenset({"records:read"}),
        )
    assert audit.events[-1].status == "timeout"


@pytest.mark.asyncio
async def test_cancellation_propagates_and_is_audited():
    started = asyncio.Event()
    async def handler(args):
        started.set()
        await asyncio.sleep(10)
        return {"value": "never"}

    host, identity, audit = setup_host(handler)
    task = asyncio.create_task(
        host.invoke(
            identity, "lookup", {"key": "x"},
            capabilities=frozenset({"records:read"}),
        )
    )
    await started.wait()
    task.cancel()
    with pytest.raises(asyncio.CancelledError):
        await task
    assert audit.events[-1].status == "cancelled"


@pytest.mark.asyncio
async def test_per_run_quota_blocks_excess_invocations():
    async def handler(args):
        return {"value": args["key"]}

    host, identity, audit = setup_host(handler, quota=1)
    caps = frozenset({"records:read"})
    await host.invoke(identity, "lookup", {"key": "first"}, capabilities=caps)
    with pytest.raises(ToolDeniedError):
        await host.invoke(identity, "lookup", {"key": "second"}, capabilities=caps)
    assert audit.events[-1].status == "quota_denied"


@pytest.mark.asyncio
async def test_concurrent_invocations_are_limited_by_semaphore():
    active = 0
    peak = 0
    lock = asyncio.Lock()

    async def handler(args):
        nonlocal active, peak
        async with lock:
            active += 1
            peak = max(peak, active)
        await asyncio.sleep(0.02)
        async with lock:
            active -= 1
        return {"value": args["key"]}

    host, identity, _ = setup_host(handler, quota=10)
    caps = frozenset({"records:read"})
    await asyncio.gather(*(
        host.invoke(identity, "lookup", {"key": str(index)}, capabilities=caps)
        for index in range(6)
    ))
    assert peak <= 2


def test_tool_contract_rejects_invalid_limits_and_sync_handlers():
    async def handler(args):
        return {"value": "ok"}

    with pytest.raises(ValueError):
        ToolDefinition("bad", "cap", {}, handler, max_concurrency=0)
    with pytest.raises(TypeError):
        ToolDefinition("sync", "cap", {}, lambda args: {"value": "unsafe"})
    with pytest.raises(ValueError):
        ToolGrant(ToolIdentity("t", "a", "g", "r"), "x", frozenset())


@pytest.mark.asyncio
async def test_approval_denial_audit_can_reenter_host_without_deadlock():
    async def handler(args):
        return {"value": args["key"]}

    class ReentrantAudit(Audit):
        host = None
        identity = None
        minted = None

        async def record(self, event):
            await super().record(event)
            if event.status == "approval_denied":
                self.minted = await self.host.issue_approval(
                    self.identity, "lookup", {"key": "approved"}, approved=True
                )

    audit = ReentrantAudit()
    host, identity, _ = setup_host(handler, approval=True, audit=audit)
    audit.host = host
    audit.identity = identity
    with pytest.raises(ToolApprovalError):
        await asyncio.wait_for(
            host.invoke(
                identity, "lookup", {"key": "blocked"},
                capabilities=frozenset({"records:read"}),
            ),
            timeout=0.5,
        )
    assert audit.minted is not None


def test_registered_tool_schema_is_defensively_frozen():
    async def handler(args):
        return {"value": args["key"]}

    schema = {
        "type": "object",
        "required": ["key"],
        "properties": {"key": {"type": "string", "minLength": 1}},
        "additionalProperties": False,
    }
    tool = ToolDefinition(
        name="lookup",
        capability="records:read",
        input_schema=schema,
        handler=handler,
    )
    schema["properties"]["key"]["minLength"] = 0
    assert tool.input_schema["properties"]["key"]["minLength"] == 1
    with pytest.raises(TypeError):
        tool.input_schema["properties"]["key"]["minLength"] = 0
