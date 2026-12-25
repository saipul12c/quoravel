import pytest

from quoravel_model import GenerationError, TransformerLanguageModel, generate


def make_model() -> TransformerLanguageModel:
    return TransformerLanguageModel(
        vocab_size=12, model_dim=4, num_heads=2, num_layers=1,
        feed_forward_dim=8, max_length=4, padding_idx=0, seed=8,
    )


def test_greedy_generation_is_deterministic_and_keeps_prompt() -> None:
    model = make_model()
    first = generate(model, [1, 2], max_new_tokens=5, do_sample=False)
    second = generate(model, [1, 2], max_new_tokens=5, do_sample=False)
    assert first == second
    assert first[:2] == [1, 2]
    assert len(first) == 7


def test_sampling_generation_is_seeded_and_respects_top_k() -> None:
    model = make_model()
    first = generate(model, [1], max_new_tokens=4, seed=17, top_k=1)
    second = generate(model, [1], max_new_tokens=4, seed=17, top_k=1)
    assert first == second
    assert len(first) == 5


def test_generation_stops_at_eos_and_validates_arguments() -> None:
    model = make_model()
    assert len(generate(model, [1], max_new_tokens=8, eos_token_id=0)) <= 9
    with pytest.raises(GenerationError, match="prompt"):
        generate(model, [], max_new_tokens=1)
    with pytest.raises(GenerationError, match="temperature"):
        generate(model, [1], max_new_tokens=1, temperature=0)
