# Task 07 — GPU Backend

**Status:** NOT_STARTED

## Before PR33
- Native Transformer and inference are CPU reference implementations.
- No GPU kernels/device backend are documented.
- KV cache, batch generation, continuous scheduling, and several attention optimizations already exist on CPU.

## Completed in PR33
- CPU+GPU parallel development decision recorded.
- No GPU dependency or kernel added; CPU remains the reference.

## To do
- Define backend/device abstraction and resource lifecycle.
- Add optional device discovery and CPU fallback.
- Prototype GPU matrix multiplication, attention/QKV, KV-cache, and batched inference incrementally.
- Add CPU/GPU numerical parity and memory lifecycle tests.
- Keep GPU CI optional and benchmark on identical hardware/configuration.

## Acceptance
- CPU-only install and tests remain green.
- GPU is optional and failures degrade safely.
- No speedup claim without reproducible benchmark evidence.

## Mini note
> Context: CPU reference is already useful. Finding: GPU is absent, not a prerequisite. Decision: develop an optional backend in parallel. Next: stabilize backend contracts and correctness tests before kernels expand.


## Backend gate clarification — 2026-12-28

- No CUDA, ROCm, or GPU dependency is introduced by this documentation/audit slice.
- First define a device-neutral tensor/operation contract and resource lifecycle; CPU is the correctness oracle.
- GPU work must be optional and capability-detected. Unsupported devices and missing drivers must leave CPU execution available.
- Numerical parity tolerances, deterministic behavior expectations, memory cleanup, and identical-hardware benchmark methodology must be defined before performance claims.
