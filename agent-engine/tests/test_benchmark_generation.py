"""Correctness tests for the native generation benchmark helpers."""

from benchmarks.benchmark_generation import full_prefix_generate, percentile
from quoravel_model import TransformerLanguageModel, generate


def make_model() -> TransformerLanguageModel:
    return TransformerLanguageModel(
        vocab_size=32,
        model_dim=8,
        num_heads=2,
        num_layers=1,
        feed_forward_dim=16,
        max_length=8,
        seed=17,
    )


def test_full_prefix_reference_matches_kv_cache_generation() -> None:
    model = make_model()
    prompt = [1, 2, 3]

    reference = full_prefix_generate(model, prompt, max_new_tokens=4)
    cached = generate(model, prompt, max_new_tokens=4, do_sample=False)

    assert reference == cached


def test_percentile_uses_nearest_rank() -> None:
    assert percentile([1.0, 2.0, 3.0, 4.0, 5.0], 0.8) == 4.0
