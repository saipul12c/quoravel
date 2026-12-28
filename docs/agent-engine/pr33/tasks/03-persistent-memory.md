# Task 03 — Persistent Memory Integration

**Status:** AUDIT COMPLETE — Python/host bridge design and runtime integration remain open.

## Existing merged baseline
- `@quoravel/ai-memory` defines `MemoryEntry`, `MemoryScope` (tenant/user/agent), importance, metadata, tags, expiry, scoped search, and an in-process store.
- It supports snapshot import/export and a `MemoryPersistenceAdapter` contract with load/save/remove/clear operations.
- `@quoravel/embeddings`, `@quoravel/ai-vector-stores`, and `@quoravel/ai-rag` own semantic embedding, vector storage, and RAG capabilities.

## Completed in PR33
- Audited merged package exports and documented ownership boundaries.
- Confirmed no production memory store or duplicate memory package should be created in the Python engine.
- Identified the missing seam: Python QAE and in-process TypeScript memory need a host bridge; a TypeScript object cannot be called directly across process boundaries.

## PR33 decision
- Define a narrow, versioned Python↔TypeScript memory bridge only when runtime integration is ready.
- Preserve tenant/user/agent/goal provenance and explicit scope on every read/write.
- Treat retrieved memory as untrusted evidence, never as tool permission or executable instruction.
- Make retention, deletion, expiry, retrieval thresholds, provenance, and stale-memory policy explicit.
- Use existing embedding/vector/RAG packages for semantic retrieval; do not duplicate those engines.
- Keep local/CPU operation first-class and persistence replaceable.

## Remaining work
- Define QAE memory protocol, transport, lifecycle, and schema compatibility.
- Add a deterministic in-memory bridge test adapter.
- Add scope mapping, tenant/agent isolation, provenance, stale-memory, and retrieval-threshold tests.
- Add restart/persistence tests through a configured host backend.
- Define deletion and retention behavior across both runtimes.

## Acceptance
- Memory survives restart through a configured backend.
- Tenant/agent boundaries are enforced on both sides of the bridge.
- Retrieval provenance and stale-memory behavior are testable.
- Adapter failures are visible; no silent fallback broadens scope or loses data.
- No duplicate memory/vector/RAG package internals are introduced into PR33.
