# Task 01 — Autonomous Agent Core

**Status:** IN_PROGRESS — bounded goal execution, durable iteration-boundary resume, SQLite checkpoint/run-envelope stores, step journal, durable queue, worker supervisor, and queue-to-runtime dispatch are implemented. Latest worker/coordination verification is pending CI.

## Before PR33
- AgentSpec, AgentTask, AgentResult, ModelProvider, AgentRuntime, ModelRouter, and AgentOrchestrator already existed.
- AgentRuntime performed one provider completion per task; there was no goal loop or validated plan graph.

## Completed in PR33
- Added qae_autonomous.py with GoalSpec, PlanStep, ExecutionPlan, GoalEvaluation, and result/event contracts.
- Added strict JSON ModelPlanGenerator and ModelGoalEvaluator.
- Added dependency validation and stable topological ordering.
- Added OrchestratorStepExecutor to reuse existing QAE dispatch.
- Added bounded Observe → Plan → Act → Evaluate, re-planning after incomplete evaluation, step/iteration/time budgets, cancellation, optional approval, and event callbacks.
- Added configurable consecutive repeated-failure detection (default: stop after the same failed-step/error signature repeats twice); this is a stop guard, not an automatic retry mechanism.
- Added tests for completion, re-planning, dependency failure, approval, cancellation, deadlines, strict JSON, provider compatibility, repeated identical failure termination, and failure-limit validation.
- Verified 237 pytest items and Ruff across the six-job Python matrix.

## Remaining work
- [x] Add versioned iteration-boundary checkpoint serialization (schema v1); runtime resume and migrations remain pending.
- Explicit retry policy with idempotency-aware opt-in; automatic retries remain disabled by default to avoid repeating side effects.
- [x] Durable iteration-boundary pause/resume with explicit replay consent and optimistic revisions.
- [x] Durable step intent journal and queue/worker dispatch bridge.
- Token/tool budgets and idempotency-aware retry policy remain pending.
- Broader state-machine/property tests and provider integration tests.
- Host bridge integration with existing TypeScript packages.

## Acceptance
- Multi-step goals terminate within explicit budgets.
- Cycles, missing dependencies, invalid JSON, and duplicate JSON keys are rejected.
- Cancellation and approval stop execution safely.
- Existing one-shot AgentRuntime API remains unchanged.

## Mini note
> Context: one-shot dispatch existed. Finding: planning and evaluation were missing. Decision: add a separate autonomous layer and reuse the provider/orchestrator. Next: strengthen state, recovery, and integration without rewriting QAE foundations.


## Process log — 2026-12-27 (Phase 1 hardening)

- **Before:** autonomous loop could re-plan after an incomplete evaluation but had no repeated-failure circuit breaker.
- **Finding:** retrying a failed executor step automatically could repeat external side effects because the current executor contract has no idempotency key/guarantee.
- **Decision:** implement a conservative stop guard, not automatic retries. The runtime compares consecutive iteration failure signatures (step_id + error); after the configured threshold (default 2), it returns failed and emits repeated_failure_detected. A clean iteration resets the counter.
- **Validation added:** repeated identical failures terminate on iteration 2; invalid thresholds are rejected.
- **Still pending:** idempotency-aware retry policy, versioned state, durable pause/resume, token accounting, and host bridge.
- **Mini note:** Context → replanning existed; Finding → repeated identical failures could consume the full iteration budget; Decision → stop rather than blindly retry side effects; Next → design retries only after idempotency semantics; Evidence → test_runtime_stops_after_repeated_identical_step_failures.


## Process log — 2026-12-27 (Checkpoint schema v1)

- Added `AutonomousCheckpoint` as a strict, versioned JSON snapshot contract for the autonomous loop's iteration-boundary state.
- Snapshot includes plan, observations, step results, goal evaluation, counters, and repeated-failure detector state.
- Round-trip, unknown schema version, duplicate JSON keys, and inconsistent detector state are covered by tests.
- No persistence or pause/resume is claimed until runtime hooks and adapter semantics are implemented.


## Process log — 2026-12-28 (cross-phase status reconciliation)

- Durable run envelopes, settled-boundary resume, step journal, SQLite queue, worker supervisor, and queue-to-runtime dispatch are now implemented in PR33; this supersedes the earlier remaining-work note that runtime resume was still absent.
- Replay remains explicit and unresolved step intents fail closed. Exactly-once external side effects are not claimed.
- Current CI correction and new coordination code are still pending full verification; no new green claim is made.
