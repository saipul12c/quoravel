# Task 05 — Durable Execution and Recovery

**Status:** IN_PROGRESS — versioned checkpoint serialization contract added; durable storage and resume remain unimplemented.

## Before PR33
- AgentOrchestrator was in-process and had no durable queue/worker ownership.
- @quoravel/ai-workflows provides in-process checkpoints and resume, but not a distributed queue with worker leases/locks.

## Completed in PR33
- No durable task store or queue has been added.
- Added `AutonomousCheckpoint` schema version 1 with strict JSON serialization, exact-field validation, duplicate-key rejection, and typed plan/result/evaluation snapshots.
- Checkpoints represent iteration-boundary state; no persistence adapter or runtime resume path is wired yet.

## To do
- [x] Define the first versioned iteration-boundary checkpoint contract and round-trip/schema rejection tests.
- [ ] Add schema migration policy and compatibility tests before changing checkpoint fields.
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


## Process log — 2026-12-27 (Checkpoint schema v1)

- **Before:** no typed/versioned autonomous run snapshot existed; only in-memory loop variables held observations, plan, results, evaluation, and repeated-failure guard state.
- **Finding:** persistence cannot safely be added until the serialized state has a stable version and strict parsing rules.
- **Change:** added `AutonomousCheckpoint` schema v1 for iteration-boundary snapshots, including goal ID, iteration/step counts, observations, plan, step results, evaluation, and repeated-failure detector state.
- **Validation:** exact top-level/nested fields, duplicate JSON keys, supported schema version, integer bounds, result status, and failure-signature consistency are checked. Non-JSON-safe values are rejected on serialization.
- **Tests:** round-trip, unknown-version/duplicate-key rejection, and inconsistent failure-state rejection.
- **Boundary:** this is a serialization contract only. No durable storage, worker lease, migration from earlier schemas, or runtime pause/resume is claimed.
- **Next:** define migration policy and persistence adapter contract; then wire checkpoint creation/resume at safe iteration boundaries.
- **Mini note:** Context → loop state existed only in memory; Finding → no stable snapshot contract; Decision → versioned strict JSON schema first; Next → migration + persistence adapter + runtime boundary hooks; Evidence → checkpoint regression tests.


## Process log — 2026-12-27 (CI diagnostic correction)

- **CI run:** 52063551749 failed in all six Python/OS jobs at test_autonomous_checkpoint_rejects_inconsistent_failure_state.
- **Failure detail:** test expected 'failure signature'; code raised 'checkpoint positive failure count requires a signature'.
- **Root cause:** diagnostic wording mismatch only; invalid checkpoint was rejected as intended.
- **Fix:** diagnostic now explicitly says 'requires a failure signature'; test remains strict and unchanged.
- **Verification:** pending new Agent Engine matrix and Ruff/benchmark smoke results.
- **Mini note:** Context → checkpoint invariant rejects positive count without signature; Finding → error phrase too vague; Decision → clarify message, retain regression; Next → verify all matrix jobs; Evidence → run 52063551749.


## Process log — 2026-12-27 (Ruff CI correction)

- **Finding:** all six Agent Engine jobs failed at Ruff with three E501 violations in checkpoint parsing (`qae_autonomous.py`, plan-step exact-key validation, step-result type predicate, evaluation exact-key validation).
- **Evidence:** workflow run 52064546643; the same commit's repository CI run 52064546565 (9/9 jobs) and staging smoke 52064546580 passed.
- **Change:** split the three expressions over multiple lines; no logic, schema fields, or test expectations changed.
- **Next:** require a fresh six-job Python matrix and benchmark smoke before marking Task 5 checkpoint slice verified.
- **Mini note:** Context → lint gate; Finding → long validation lines; Decision → preserve strict Ruff and reformat source; Next → rerun CI; Evidence → run 52064546643.
