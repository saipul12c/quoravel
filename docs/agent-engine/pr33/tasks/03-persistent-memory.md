# Task 03 — Persistent Memory Integration

**Status:** Python memory contract and durable local adapter implemented; TypeScript host bridge and autonomous-runtime injection remain open.

## Existing merged baseline
- `@quoravel/ai-memory` defines `MemoryEntry`, `MemoryScope` (tenant/user/agent), importance, metadata, tags, expiry, scoped search, and an in-process store.
- It supports snapshot import/export and a `MemoryPersistenceAdapter` contract with load/save/remove/clear operations.
- `@quoravel/embeddings`, `@quoravel/ai-vector-stores`, and `@quoravel/ai-rag` own semantic embedding, vector storage, and RAG capabilities.

## Implemented in PR33
- Added `qae_memory.py` with replaceable async `MemoryStore` protocol and explicit `MemoryScope`, `MemoryProvenance`, `MemoryRecord`, `MemoryQuery`, and `MemoryHit` contracts.
- Scope is mandatory for tenant, agent, and goal; user scope is optional but matched exactly (including null) on reads and deletes.
- Added strict schema-v1 `memory_record_to_payload` / `memory_record_from_payload` wire serializers; unknown/missing fields and unsupported versions fail closed.
- Added durable `SQLiteMemoryStore`: WAL mode, parameterized SQL, per-operation connections, persistent path requirement, expiry filtering/purge, scoped deletion, deterministic keyword/importance ranking, tags, and retrieval thresholds.
- Added retrieval/deletion audit events. Retrieval stores a SHA-256 query fingerprint and returned IDs, not the raw query text. Audit-sink failures propagate rather than silently returning unaudited results.
- Added regression tests for restart persistence, tenant/agent/goal/user isolation, tag/score filters, expiry and purge, exact-scope deletion, audit behavior, duplicate IDs, malformed metadata, provenance, and path validation.
- Registered the module in setuptools packaging. The adapter uses only Python standard-library SQLite and remains CPU/local-first.

## PR33 boundaries
- This is a Python-side adapter boundary, not a replacement for TypeScript `@quoravel/ai-memory`.
- Semantic embeddings, vector storage, and RAG remain owned by the existing merged packages.
- Retrieved memory is untrusted evidence, never tool permission or executable instruction.
- Memory records carry provenance and explicit tenant/agent/goal namespace. No implicit cross-scope fallback is permitted.

## Remaining work
- Define a live Python↔TypeScript host transport and schema compatibility contract (the Python schema-v1 serializer is now implemented).
- Add an in-memory fake adapter for deterministic host-bridge contract tests.
- Inject memory into autonomous observe/plan/evaluate context with explicit opt-in and scope.
- Add cross-runtime restart, deletion, retention, and failure-propagation acceptance tests.

## Acceptance
- Local memory survives process/store recreation through SQLite.
- Tenant/agent/goal/user boundaries are enforced in every query and delete.
- Retrieval provenance, expiry, tags, thresholds, and audit output are testable.
- Adapter and audit failures are visible; no silent fallback broadens scope or loses data.
- No duplicate memory/vector/RAG package internals are introduced into PR33.
- TypeScript host integration is not considered complete until transport and cross-runtime tests exist.


## Audit coverage follow-up — 2027-01-01

- Added a `store` audit event after a memory record has been durably inserted.
- Added a `purge_expired` audit event containing the exact deterministically ordered record IDs removed by the purge. Global purge events use a null scope rather than inventing a tenant scope.
- Audit sink errors remain visible. Because SQLite mutation commits before the asynchronous audit callback, an audit error does **not** roll back the already committed store/purge operation; callers must treat the outcome as persisted-but-audit-failed and reconcile through the audit/operations channel.
- Added regression tests for successful store auditing, persisted data after store-audit failure, exact purge IDs, and purge-audit failure after deletion.
- Fresh full CI is required; this batch is not marked verified until Python matrix, repository CI, and staging smoke pass.


## Deep immutability hardening — 2027-01-02

- MemoryRecord snapshots metadata at construction and recursively freezes nested objects/arrays. Caller mutations and direct nested mutation cannot alter the record contract.
- The schema-v1 wire serializer returns detached ordinary JSON dict/list values; editing a payload cannot mutate the record.
- Regression coverage includes source detachment, nested mutation rejection, and wire-payload isolation. Fresh full CI is required.


## Tag collection immutability — 2027-01-02

- MemoryRecord and MemoryQuery now snapshot accepted list inputs into tuples after validation. A caller cannot mutate the tags of an already-created frozen contract by retaining and editing the original list.
- Added regression tests for source-list detachment on both record and query contracts.
- This closes a shallow immutability gap alongside metadata freezing; full Python CI remains required.
