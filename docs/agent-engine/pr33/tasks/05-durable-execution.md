# Task 05 — Durable Execution and Recovery

**Status:** NOT_STARTED

## Before PR33
- AgentOrchestrator was in-process and had no durable queue/worker ownership.
- @quoravel/ai-workflows provides in-process checkpoints and resume, but not a distributed queue with worker leases/locks.

## Completed in PR33
- No durable task store or queue has been added.
- The autonomous runtime enforces in-memory step/iteration/time budgets only.

## To do
- Define versioned task/run state and migrations.
- Define persistence and queue adapter protocols.
- Add worker leases/locks, idempotency keys, retry/dead-letter semantics, and cleanup.
- Add checkpoint/resume and crash recovery.
- Reuse @quoravel/ai-workflows for local workflow checkpointing through a host adapter; implement only missing distributed durability semantics in QAE.
- Add fault-injection tests proving side effects are not duplicated.

## Acceptance
- Eligible tasks resume after process restart.
- Duplicate side effects are prevented or reconciled.
- Storage and queue backends remain replaceable.

## Mini note
> Context: local workflow checkpoints exist in the TypeScript ecosystem. Finding: distributed durability and worker leases are still missing. Decision: add only those missing semantics. Next: design state versioning and idempotency.
