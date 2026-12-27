# Task 02 — Multi-Agent Coordination

**Status:** NOT_STARTED

## Before PR33
- AgentOrchestrator could register agents and dispatch a task.
- There was no verified supervisor, delegation protocol, shared-message contract, or conflict resolver.
- @quoravel/ai-workflows already owns generic DAG execution/retry/timeout/checkpoint behavior inside the TypeScript process.

## Completed in PR33
- The autonomous plan can address different registered agent names through the existing orchestrator, but this is sequential subtask dispatch, not a supervisor/delegation system.

## To do
- Define supervisor and specialist roles with explicit responsibilities.
- Add delegation envelopes, correlation IDs, task ownership, and scoped shared context.
- Add bounded concurrency and dependency-aware parallelism.
- Add conflict resolution, partial failure handling, timeout propagation, and cancellation.
- Add recursion/spawn-depth and total-agent budgets.
- Integrate @quoravel/ai-workflows through a host adapter rather than rebuilding a generic workflow engine.

## Acceptance
- Delegation is attributable and bounded.
- Conflicts, partial failures, and cancellations are observable.
- No runaway agent spawning or duplicate work.

## Mini note
> Context: a registry/dispatcher exists. Finding: dispatch is not multi-agent coordination. Decision: add supervisor semantics above the existing dispatcher and reuse the TypeScript workflow engine where hosted. Next: specify delegation messages and failure modes.
