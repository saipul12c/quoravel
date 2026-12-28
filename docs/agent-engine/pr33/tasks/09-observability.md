# Task 09 — Observability and Integration

**Status:** PARTIAL — event callbacks and local worker counters exist; stable cross-component schema and exporters remain open.

## Existing PR33 baseline
- Autonomous runtime emits `AutonomousEvent` callbacks, but event type is currently a free-form string.
- Queue/worker state is queryable and `QAEWorker.stats` exposes process-local counters.
- Delegation outcomes now carry delegation/correlation/parent/task identity.
- Durable queue and run envelope provide state that can be correlated, but no common trace context is propagated across all components yet.

## PR33 decision
- Define stable versioned event names and fields shared by goal, delegation, queue, worker, journal, and tool bridge.
- Propagate goal/run ID, correlation ID, parent task ID, delegation ID, step/task ID, worker ID, and attempt/revision where applicable.
- Keep metrics exporters optional and dependency-free; adapters may bridge to OpenTelemetry or host metrics.
- Separate counters, gauges, durations, and structured events. Process-local counters must never be described as durable fleet totals.
- Avoid high-cardinality labels containing prompt text, user content, or secrets.

## Remaining work
- Define event schema and compatibility/version policy.
- Add correlation propagation from queued goal through runtime steps and specialist delegation.
- Add counters for queue claims/retries/dead letters, step recovery, worker lease losses, and delegation outcomes.
- Add trace exporter interface and no-op default.
- Add tests for event ordering, missing IDs, callback failures, and privacy-safe attributes.
- Add integration acceptance matrix and benchmark metadata.

## Acceptance
- Every lifecycle event is attributable and schema-versioned.
- Correlation survives queue/restart/delegation boundaries.
- Metrics clearly distinguish process-local from durable values.
- Exporter failures do not silently corrupt task state.
