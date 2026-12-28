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
- [ ] 11. Add dependency-aware delegation waves.
- [ ] 12. Add supervisor policy, capability routing, and conflict resolution.
- [ ] 13. Add run-wide spawn/delegation budgets and cycle prevention.

## Phase 3 — Persistent memory
- [ ] 14. Audit existing @quoravel/ai-memory and QAE context boundaries.
- [ ] 15. Define memory record provenance and namespace contracts.
- [ ] 16. Define tenant/agent/goal scope isolation tests.
- [ ] 17. Add replaceable memory-store protocol and CPU/local adapter.
- [ ] 18. Add retention, deletion, and retrieval audit behavior.

## Phase 4 — Permissioned tools and sandbox
- [ ] 19. Audit existing @quoravel/ai-tools and guardrails before adding Python APIs.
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
- [ ] 31. Audit native training checkpoint completeness and optimizer state.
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
