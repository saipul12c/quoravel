# Task 03 — Persistent Memory Integration

**Status:** NOT_STARTED

## Before PR33
- QAE had no verified persistent agent-memory integration.
- @quoravel/ai-memory provides scoped keyword memory and a persistence adapter contract.
- @quoravel/embeddings, @quoravel/ai-vector-stores, and @quoravel/ai-rag own semantic embedding/retrieval capabilities.

## Completed in PR33
- Recorded package ownership and the need for a Python↔TypeScript bridge.
- No production memory store or duplicate memory package has been created.

## To do
- Define QAE memory protocols, lifecycle, scope, retention, and access controls.
- Bridge to @quoravel/ai-memory and persistence adapters.
- Use embeddings/vector stores/RAG for semantic retrieval; do not reimplement them.
- Add provenance, relevance thresholds, stale-memory policy, and tenant/agent isolation.
- Add deterministic test adapter and restart/retrieval/isolation tests.

## Acceptance
- Memory survives restart through a configured backend.
- Tenant/agent boundaries are enforced.
- Retrieval provenance and stale-memory behavior are testable.

## Mini note
> Context: PR30 already owns memory and vector packages. Finding: Python cannot call in-process TypeScript stores directly. Decision: define a narrow bridge and adapters. Next: settle transport and scope propagation before persistence implementation.
