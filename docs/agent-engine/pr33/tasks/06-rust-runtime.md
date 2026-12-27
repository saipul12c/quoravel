# Task 06 — Rust Runtime Acceleration

**Status:** NOT_STARTED

## Before PR33
- The Agent Engine runtime/model reference path is Python.
- No Rust extension or native Rust runtime backend is present in the documented baseline.

## Completed in PR33
- Hybrid language decision recorded.
- No Rust code or mandatory Rust dependency added.

## To do
- Profile representative workloads and select a measured hot path.
- Define a stable Python↔Rust boundary and optional PyO3/maturin extension.
- Candidate hot paths: scheduler primitives, tokenizer hot paths, cache bookkeeping, serialization.
- Keep Python fallback and CPU-only installation fully functional.
- Add parity tests and same-host benchmark comparisons.

## Acceptance
- Rust is optional.
- Python fallback remains behaviorally correct.
- A Rust component is retained only when benchmark evidence shows a material benefit.

## Mini note
> Context: hybrid architecture is approved. Finding: language choice alone does not prove speed. Decision: profile first and port only measured bottlenecks. Next: establish workload baselines.
