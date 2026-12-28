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


## Profiling gate clarification — 2026-12-28

- No Rust code, extension, or mandatory build dependency is being added in this slice.
- Required before implementation: capture same-host Python baselines for tokenizer encode/decode, attention/forward pass, generation throughput, and queue/serialization overhead with fixed model shape, input length, batch size, seed, warmup, and repetition count.
- Candidate selection must include profiling evidence and a material bottleneck; do not port orchestration or IO merely because Rust is available.
- Rust remains optional, with Python fallback and CPU-only installation as acceptance requirements.
