# Task 09 — Observability, Evaluation, and Framework Integration

**Status:** NOT_STARTED

## Before PR33
- @quoravel/telemetry and @quoravel/tracing provide TypeScript metrics/span primitives.
- @quoravel/ai-evaluation provides dataset evaluation.
- @quoravel/ai-core QAEProvider currently advertises streaming/tools/embeddings as unsupported, although the Python HTTP server has SSE.
- No Python↔TypeScript host bridge for autonomous events is present.

## Completed in PR33
- Autonomous runtime emits lightweight plan/step/goal event callbacks.
- Adapter ownership and QAEProvider capability gaps are recorded.
- No duplicate observability/evaluation package has been created.

## To do
- Define versioned event/trace schema and host transport.
- Adapt QAE events to @quoravel/telemetry and @quoravel/tracing.
- Integrate @quoravel/ai-evaluation and testing packages.
- Reconcile QAEProvider streaming capability with the server SSE endpoint.
- Add task success, latency, token, memory, failure, policy-denial, and tool metrics.
- Add end-to-end example and operational/security documentation without taking over starter/generator scope.

## Acceptance
- Autonomous runs can be inspected end-to-end.
- Traces and metrics are attributable and redact secrets.
- TypeScript integration reuses existing package contracts.

## Mini note
> Context: telemetry/tracing/evaluation packages already exist. Finding: Python events and TypeScript packages are not bridged yet. Decision: standardize event/transport contracts and adapt. Next: settle the host bridge before building dashboards or duplicating metrics.
