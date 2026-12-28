# Task 08 — Native Training and Inference

**Status:** AUDIT COMPLETE — optimizer expansion and training lifecycle improvements remain open.

## Existing merged baseline
- Native CPU Transformer inference, tokenizer, generation, batching, and streaming are already part of the Quoravel model engine.
- Training utilities provide dataset batching, MSE, evaluation, and supervised training.
- The current optimizer implementation provides SGD and gradient clipping; AdamW is not present in the audited implementation.
- Model checkpoints validate model parameters, SGD configuration, and metadata. Optimizer configuration is persisted, but SGD has no momentum/slot state to restore.

## PR33 decision
- Do not rebuild native inference or tokenizer functionality from PR28.
- Preserve CPU inference and training as the reference implementation.
- Add optimizer choices only with numerical correctness, deterministic tiny-model tests, and checkpoint compatibility.
- Any new optimizer with internal state must persist and restore that state atomically with model parameters and training progress.
- Keep training artifacts versioned, integrity-checked, and provenance-aware.

## Remaining work
- Evaluate whether AdamW is required for the planned native training roadmap.
- Define optimizer state schema/versioning before adding stateful optimizers.
- Add deterministic tiny-model convergence and gradient regression tests.
- Add resume-equivalence tests comparing uninterrupted training with save/reload/resume.
- Add artifact metadata for tokenizer/model config, dataset identity, seed, and training configuration.
- Benchmark CPU training/inference with fixed methodology before considering acceleration.

## Acceptance
- Training resume reproduces uninterrupted training within defined numerical tolerance.
- Optimizer state and model weights cannot become mismatched.
- CPU-only execution remains first-class.
- No inference/training capability from PR28 is reimplemented.
