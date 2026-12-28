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
- [ ] 05. Define specialist profiles and role contracts.
- [ ] 06. Add versioned delegation envelopes and correlation IDs.
- [ ] 07. Add strict JSON, duplicate-key, and unknown-field validation.
- [ ] 08. Add bounded parallel delegation with stable result ordering.
- [ ] 09. Add per-delegation JSON context isolation.
- [ ] 10. Add partial-failure and cancellation semantics.
- [ ] 11. Add dependency-aware delegation waves.
- [ ] 12. Add supervisor policy, capability routing, and conflict resolution.
- [ ] 13. Add run-wide spawn/delegation budgets and cycle prevention.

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
Phase 2 items 05–10 have source and regression tests committed, but remain unchecked until the latest six-job Python matrix, repository CI, and staging smoke all pass. The worker correction and coordination module share that same verification gate.


## Additional phase audits — 2026-12-28
- **Native training:** audited `training.py`, `optim.py`, and `checkpoint.py`. The current optimizer is SGD with gradient clipping; checkpoints persist model parameters, SGD configuration, and metadata. AdamW is not present. Any future stateful optimizer must version and persist its internal state with model/training progress.
- **Rust:** no Rust implementation is added before comparable Python profiling for tokenizer, forward/attention, generation, and queue/serialization hot paths.
- **GPU:** no GPU dependency is added before device abstraction, CPU parity, resource lifecycle, and deterministic fallback contracts are defined.
- **Observability:** existing autonomous events are free-form strings and worker counters are process-local. A stable versioned cross-component event/trace contract remains open.
