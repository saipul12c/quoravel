# Task 04 — Permissioned Tools and Sandbox

**Status:** IN_PROGRESS — a Python deny-by-default invocation boundary and adversarial tests are implemented; host transport, durable audit storage, TypeScript integration, and process isolation remain open.

## Existing merged baseline
- `@quoravel/ai-tools` provides tool schemas, permissions, an optional authorization callback, timeout, AbortSignal cancellation, result statuses, and best-effort audit events.
- `@quoravel/guardrails` provides input/output guardrail pipelines, allow/deny verdicts, violation records, redaction, blocked-term checks, and prompt-injection checks.
- The TypeScript tool registry executes handlers in-process; it is **not** a sandbox.
- Permission labels are descriptive unless the authorization callback enforces them. Cancellation is cooperative, and the current audit sink is best-effort (sink failures are swallowed).

## Completed in PR33
- Audited the merged package contracts and recorded their limitations.
- Preserved the no-arbitrary-shell/no-model-generated-code baseline.
- Added `agent-engine/qae_tools.py` as a Python-side host boundary; it does not duplicate the TypeScript registry or guardrail internals.
- Added exact tenant/agent/goal/run identity grants and capability checks. Model output and role labels do not grant permission.
- Added strict input/output validation for a deliberately bounded JSON Schema subset.
- Added one-use approval tokens bound to identity, tool name, canonical argument SHA-256, and expiry.
- Added per-run call quotas, per-tool concurrency bounds, async timeout, cancellation propagation, and mandatory audit-sink writes.
- Added tests for scope escalation, missing capability, unregistered tools, malformed arguments/results, approval tampering/expiry/replay, audit outage, timeout, cancellation, quota, and concurrency.
- Added the module to the Python distribution entry points.

## Security and contract notes
- Only explicitly registered async Python handlers can be invoked. Async handlers are required so timeout/cancellation can be delivered cooperatively; this is not a process sandbox.
- Audit sink must expose async `record(event)`. A failed mandatory audit write prevents handler invocation or causes the invocation to fail closed.
- Approval issuance is an explicit host action (`issue_approval(..., approved=True)`), not an autonomous model decision. The approval token is one-use and cannot authorize altered arguments or another run identity.
- Grants must match all identity fields and the exact tool name; the invocation must also present the required capability. Delegated agents need their own grant; parent grants are not inherited.
- The JSON Schema validator intentionally supports a small subset (`type`, `required`, `properties`, `additionalProperties`, `enum`, string length, numeric bounds, and array `items`). It is not advertised as a complete JSON Schema implementation.
- The current audit sink is an injected contract. No durable audit database, remote transport, cross-process approval store, or tamper-evident log is included yet.
- Async cancellation is cooperative. A handler that has already caused an external side effect cannot be rolled back; use provider idempotency keys and reconciliation.

## Remaining work
- Define a versioned Python↔TypeScript host bridge and map the existing `@quoravel/ai-tools` contract without duplicating its registry.
- Add a durable append-only audit adapter with retention, integrity checks, and failure/recovery semantics.
- Propagate run/delegation deadlines and cancellation through the bridge.
- Add provider idempotency contracts and approval persistence/revocation semantics.
- Design a separate OS/container isolation boundary before any untrusted process/code feature.
- Extend property/fuzz tests and verify all supported platforms in CI.

## Acceptance
- Missing policy/identity denies invocation.
- Denied actions cannot reach handlers.
- Cross-agent delegation cannot escalate permissions.
- Sensitive operations require explicit policy and approval.
- Tool execution is bounded and auditable; the in-process adapter is never called a sandbox.
- No raw model-generated command or code is executed.
