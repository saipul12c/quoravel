# PR33 — 35-work cross-phase implementation batch

This is a rolling work register, not a claim that all items are complete. Work is
split into independently reviewable slices. Existing PR28/PR30 foundations are
reused; PR31 is out of scope. PR33 stays Draft until the owner approves merge.

## Phase 1 — Autonomous core hardening
- [ ] 01. Audit goal/checkpoint/run-envelope schema compatibility.
- [ ] 02. Define explicit checkpoint migration policy.
- [ ] 03. Add migration compatibility fixtures for supported schema versions.
- [ ] 04. Add cancellation and timeout boundary fault-injection tests.

## Phase 2 — Multi-agent coordination
- [x] 05. Define specialist profiles and role contracts.
- [x] 06. Add versioned delegation envelopes and correlation IDs.
- [x] 07. Add strict JSON, duplicate-key, and unknown-field validation.
- [x] 08. Add bounded parallel delegation with stable result ordering.
- [x] 09. Add per-delegation JSON context isolation.
- [x] 10. Add partial-failure and cancellation semantics.
- [ ] 11. Add dependency-aware delegation waves (implementation committed; fresh CI pending).
- [x] 12a. Enforce required capabilities against specialist profiles before provider execution (CI verified on head 73d61f0).
- [ ] 12b. Add supervisor policy planning and conflict resolution.
- [ ] 13. Add run-wide spawn/delegation budgets and cycle prevention (run-wide delegation budget and ID reuse prevention implemented; fresh CI pending).

## Phase 3 — Persistent memory
- [x] 14. Audit existing @quoravel/ai-memory and QAE context boundaries.
- [ ] 15. Define memory record provenance and namespace contracts.
- [ ] 16. Define tenant/agent/goal scope isolation tests.
- [ ] 17. Add replaceable memory-store protocol and CPU/local adapter.
- [ ] 18. Add retention, deletion, and retrieval audit behavior.

## Phase 4 — Permissioned tools and sandbox
- [x] 19. Audit existing @quoravel/ai-tools and guardrails before adding Python APIs.
- [ ] 20. Define tool capability manifest and deny-by-default policy.
- [ ] 21. Add approval-bound invocation envelope and correlation.
- [ ] 22. Add tool input/output schema validation and redaction.
- [ ] 23. Add audit trail and untrusted-output boundary tests.

## Phase 5 — Durable execution
- [ ] 24. Fix and verify current worker test correction across OS/Python matrix.
- [ ] 25. Add unresolved-intent reconciliation workflow (never auto-replay ambiguous side effects).
- [ ] 26. Add queue/run/journal retention and cleanup policy.
- [ ] 27. Add worker restart and lease-loss fault injection across process boundaries.

## Phase 6 — Rust runtime
- [ ] 28. Establish comparable Python CPU profiling baseline.
- [ ] 29. Specify stable Rust/Python boundary and CPU fallback contract.

## Phase 7 — GPU backend
- [ ] 30. Define optional device capability discovery and CPU parity tests.

## Phase 8 — Native training and inference
- [x] 31. Audit native training checkpoint completeness and optimizer state.
- [ ] 32. Add deterministic tiny-model training/evaluation regression.

## Phase 9 — Observability and integration
- [ ] 33. Define stable run/delegation event names and schema.
- [ ] 34. Add trace/correlation propagation across queue, runtime, and delegation.
- [ ] 35. Add integration acceptance matrix and benchmark metadata.
- [x] 36. Add per-delegation deadlines with explicit timeout-vs-provider-error semantics (CI verified on head 73d61f0).

## Batch rules
- A checkbox is complete only after source, tests, and required docs are committed.
- CI failures are recorded with root cause and must be corrected without weakening tests.
- Rust/GPU implementation is gated by measured profiling and must preserve CPU-only operation.
- Exactly-once external side effects are never claimed; use provider idempotency or explicit reconciliation.


## Audit findings — reuse merged ecosystem packages
- **Memory:** `@quoravel/ai-memory` already defines scoped records (`tenantId`, `userId`, `agentId`), expiry, importance, tags, search, snapshots, an in-process store, and a persistence adapter contract. PR33 must not recreate those TypeScript package internals. The next gap is a host adapter/interoperability contract and cross-runtime scope mapping, not another memory engine.
- **Tools:** `@quoravel/ai-tools` already has tool schemas, authorization callback, permissions, timeout, AbortSignal cancellation, and audit events. `@quoravel/guardrails` already provides input/output pipelines, violations, redaction, blocked terms, and prompt-injection checks. PR33 should add only the Python-to-host invocation boundary and policy context if required; no arbitrary shell/code execution.
- **Workflows:** `@quoravel/ai-workflows` already owns dependency-aware workflow steps, retries, cancellation, timeout, checkpoints, and resume. Python coordination should expose a host adapter instead of duplicating generic DAG execution.
- These audits are documented against the merged `main` baseline. No package source under PR28/PR30 or PR31 was changed.


## Verification gate
Phase 2 items 05–10 have source and regression tests committed and are verified on the latest shared head: Agent Engine Python CI `52234406869` passed 6/6 (336 tests on Linux; 335 plus one privileged symlink skip on Windows, Ruff clean), Repository CI `52234406856` passed 9/9, and staging smoke `52234406870` passed 1/1. The worker test-source correction and coordination module are included in this verification gate.


## Additional phase audits — 2026-12-28
- **Native training:** audited `training.py`, `optim.py`, and `checkpoint.py`. The current optimizer is SGD with gradient clipping; checkpoints persist model parameters, SGD configuration, and metadata. AdamW is not present. Any future stateful optimizer must version and persist its internal state with model/training progress.
- **Rust:** no Rust implementation is added before comparable Python profiling for tokenizer, forward/attention, generation, and queue/serialization hot paths.
- **GPU:** no GPU dependency is added before device abstraction, CPU parity, resource lifecycle, and deterministic fallback contracts are defined.
- **Observability:** existing autonomous events are free-form strings and worker counters are process-local. A stable versioned cross-component event/trace contract remains open.


## Follow-up batch — delegation deadlines (2026-12-28)
- Implemented item 36 in `qae_coordination.py`: schema-v1 envelope supports an optional finite positive timeout; expired specialist work is cancelled and reported as a failed outcome.
- Added regression coverage for invalid timeout values, timeout cancellation with concurrent success, and distinguishing provider-raised `TimeoutError` from deadline expiry.
- Source and tests are committed; full CI verification is pending. Item 36 remains unchecked until all required workflows pass.


## Follow-up batch — capability-aware delegation (2026-12-28)
- Implemented optional `required_capabilities` in the schema-v1 delegation envelope and enforce capability matching against the registered specialist profile before dispatch.
- Kept old schema-v1 envelopes compatible by treating the new field as optional during deserialization.
- Added tests for serialization, malformed/duplicate requirements, missing-capability denial before provider execution, and successful capability match.
- Source/tests committed; CI verification pending. Do not mark this item complete until all required checks pass.


## Verification update — capability routing and delegation deadlines (2026-12-28)
- Latest verified coordination head 73d61f0c0e86317e6f422ce51ea84c927c06dead.
- Agent Engine Python CI 52260475819, Repository CI 52260475830, and staging smoke 52260475771 all completed successfully.
- This verifies capability checks and per-delegation deadlines. Dependency-aware waves were committed afterwards and remain pending fresh CI.


## Follow-up batch — run-wide delegation accounting (2026-12-28)
- Added a bounded total delegation budget per coordinator run, with consumed/remaining counters.
- Enforced globally unique delegation/task IDs within the coordinator instance.
- Added tests for cross-batch budget exhaustion and duplicate identity rejection.
- Source and tests committed; fresh CI verification pending.


## Delegation DAG preflight hardening (2026-12-28)
- `delegate_waves` now validates the entire graph before dispatching any specialist: envelope types, correlation/parent identity, unique run IDs, depth, registered specialist role, required capabilities, and total run budget.
- This prevents partial side effects when a later dependency wave contains an invalid capability or would exceed the total run budget.
- Added tests proving invalid correlation, capability, and total-budget conditions fail before the provider is invoked.
- Fresh CI remains pending for the latest source/test changes.


- [ ] Add deterministic supervisor specialist routing (implemented with capability filtering, preference order, and priority; fresh CI pending).


## Deterministic supervisor routing — implementation (2026-12-28)
- Added integer priority to specialist profiles and `select_specialist` for deterministic capability-aware routing.
- Selection order is explicit preferred-agent order, then descending profile priority, then stable agent-name ordering; excluded agents and capability mismatches are filtered before selection.
- No eligible specialist fails closed. No model-generated routing expression or shell execution is introduced.
- Added tests for priority, capability filtering, preference, exclusion, no-match behavior, invalid priorities, and deterministic selection.
- Fresh CI pending.


- [ ] Add deterministic conflict resolution (implemented: priority, first-success, exact consensus; fresh CI pending).


## Deterministic conflict resolution — implementation (2026-12-28)
- Added `resolve_conflict` with explicit `first_success`, `priority`, and `consensus` strategies.
- Priority resolution selects the highest-priority registered specialist and breaks ties by agent name; input order does not affect this strategy.
- Consensus requires exact normalized text agreement (surrounding whitespace ignored); disagreement fails closed instead of silently selecting a potentially conflicting answer.
- Failed results are excluded; malformed, duplicate-agent, mixed-task, or unregistered candidates are rejected.
- Added regression tests for priority/tie-break, first-success, consensus, disagreement, unsupported policy, and invalid candidates. Fresh CI pending.
