# Task 04 — Permissioned Tools and Sandbox

**Status:** AUDIT COMPLETE — QAE host invocation bridge, policy propagation, and isolated execution remain open.

## Existing merged baseline
- `@quoravel/ai-tools` provides tool schemas, permissions, an optional authorization callback, timeout, AbortSignal cancellation, result statuses, and best-effort audit events.
- `@quoravel/guardrails` provides input/output guardrail pipelines, allow/deny verdicts, violation records, redaction, blocked-term checks, and prompt-injection checks.
- The TypeScript tool registry executes handlers in-process; it is **not** a sandbox.
- Permission labels are descriptive unless the authorization callback enforces them. Cancellation is cooperative, and the current audit sink is best-effort (sink failures are swallowed).

## Completed in PR33
- Audited the merged package contracts and recorded their limitations.
- Preserved the no-arbitrary-shell/no-model-generated-code baseline.
- Confirmed the autonomous text-subtask runtime does not invoke external tools.

## PR33 decision
- Do not recreate tool registry or guardrail internals in Python.
- Add a versioned host bridge only if QAE needs to invoke an existing registered tool.
- Authorization must be deny-by-default at the invocation boundary; agent role or model output alone is never permission.
- Propagate parent run ID, delegation/correlation ID, actor/agent identity, scoped capabilities, deadline, and cancellation.
- Validate tool input/output contracts and treat tool results as untrusted data.
- Never execute arbitrary model-generated shell commands, Python, JavaScript, dynamic imports, or raw code.
- Risky process/code execution requires a separately designed isolated boundary; the in-process registry is not enough.
- Require human approval for destructive/external operations and preserve an auditable decision record.

## Remaining work
- Define request/result bridge schemas and transport.
- Add per-agent permissions, quotas, timeout, cancellation, idempotency, and durable audit requirements.
- Add explicit approval binding to the exact payload and expiry.
- Design a separate sandbox boundary before any untrusted process/code feature.
- Test denial, malformed input, timeouts, cancellation, audit durability, and isolation failure cases.

## Acceptance
- Missing policy/identity denies invocation.
- Denied actions cannot reach handlers.
- Cross-agent delegation cannot escalate permissions.
- Sensitive operations require explicit policy and approval.
- Tool execution is isolated where required and auditable.
- No raw model-generated command is executed.
