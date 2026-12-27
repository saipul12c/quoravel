# Task 04 — Permissioned Tools and Sandbox

**Status:** NOT_STARTED

## Before PR33
- QAE deliberately did not execute arbitrary shell commands or model-generated code.
- @quoravel/ai-tools provides schema validation, an optional authorization callback, timeout/cancellation, and best-effort audit.
- The TypeScript registry runs handlers in-process; it is not a sandbox. Permission labels are descriptive unless authorize enforces them. Cancellation is cooperative and audit sink failures are swallowed.

## Completed in PR33
- Recorded the security boundary and the requirement for fail-closed authorization.
- The initial autonomous runtime dispatches text subtasks only; it does not invoke external tools.

## To do
- Define tool request/result schemas and a bridge to the existing registry.
- Require authorization for every sensitive action; fail closed if policy is unavailable.
- Add per-agent permissions, quotas, timeouts, cancellation, idempotency, and audit.
- Add a separate isolated execution boundary for untrusted code/processes.
- Require human approval for destructive/external operations.
- Test denial, malformed input, timeouts, cancellation, audit durability, and sandbox escape attempts.

## Acceptance
- No raw model-generated command is executed.
- Denied actions cannot reach handlers.
- Sensitive operations require explicit policy/approval.
- Tool execution is isolated and auditable.

## Mini note
> Context: safe no-shell baseline exists. Finding: a tool registry is not a sandbox. Decision: mediate every call, fail closed, and isolate risky execution. Next: threat model and authorization bridge contract.
