# Task 08 — Native Model Training and Inference Improvements

**Status:** NOT_STARTED

## Before PR33
- PR28 already provides tokenizer/BPE, CPU Transformer, tensor/autograd, SGD training, checkpoint/artifact, KV cache, batch generation, and benchmark scripts.
- Gradient clipping is already implemented.
- Checkpoint metadata currently covers SGD; pretrained Quoravel weights are not bundled.

## Completed in PR33
- Existing capabilities and gaps were recorded to prevent duplicate implementation.
- No second Transformer or duplicate tokenizer was created.

## To do
- Add Adam/AdamW and serialize optimizer state in checkpoints.
- Evaluate dropout, initialization, mixed precision, quantization, and instruction-tuning improvements.
- Improve artifact provenance and chat-template metadata.
- Extend quality/regression evaluation and deterministic resume tests.
- Consider paged KV cache/speculative decoding/distributed training only after profiling and correctness evidence.

## Acceptance
- Existing model stack is extended in place.
- Checkpoint/resume includes optimizer state.
- Quality and performance comparisons are reproducible.
- CPU remains a first-class backend.

## Mini note
> Context: the native model foundation is already substantial. Finding: optimizer-state and acceleration gaps remain, but core Transformer/tokenizer/training exist. Decision: extend rather than rebuild. Next: audit checkpoint extension points before AdamW.
