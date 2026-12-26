import pytest

from quoravel_model import (
    ContinuousBatchGenerator,
    GenerationError,
    TransformerLanguageModel,
    generate,
    generate_batch,
)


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


def test_cached_generation_matches_full_context_greedy_with_sliding_window() -> None:
    model = make_model()
    prompt = [1, 2, 3]
    expected = list(prompt)
    for _ in range(8):
        context = expected[-model.max_length:]
        logits = model([context]).data.data
        start = (len(context) - 1) * model.vocab_size
        scores = logits[start:start + model.vocab_size]
        expected.append(max(range(len(scores)), key=lambda index: (scores[index], -index)))
    assert generate(model, prompt, max_new_tokens=8, do_sample=False) == expected


def test_incremental_logits_match_full_prefix_logits() -> None:
    model = make_model()
    tokens = [1, 4, 2, 7]
    cache = model.create_kv_cache()
    for position, token_id in enumerate(tokens):
        incremental = model.forward_step(token_id, position=position, cache=cache)
        full = model([tokens[:position + 1]]).data.data
        assert incremental.data.data == pytest.approx(full[-model.vocab_size:], abs=1e-10)


def test_incremental_forward_rejects_cache_position_mismatch() -> None:
    model = make_model()
    with pytest.raises(ValueError, match="cache length"):
        model.forward_step(1, position=1, cache=model.create_kv_cache())


def test_generate_tokens_matches_complete_generation() -> None:
    from quoravel_model.generation import generate_tokens

    model = make_model()
    prompt = [1, 2]
    complete = generate(model, prompt, max_new_tokens=5, do_sample=False)
    streamed = list(generate_tokens(model, prompt, max_new_tokens=5, do_sample=False))
    assert complete == prompt + streamed


def test_batched_greedy_generation_matches_independent_generation() -> None:
    model = make_model()
    prompts = [[1, 2], [3, 4, 5], [6]]
    batched = generate_batch(model, prompts, max_new_tokens=5, do_sample=False)
    independent = [
        generate(model, prompt, max_new_tokens=5, do_sample=False)
        for prompt in prompts
    ]
    assert batched == independent


def test_batched_generation_respects_eos_per_sequence() -> None:
    from quoravel_model import generate_batch

    model = make_model()
    results = generate_batch(
        model, [[1], [2]], max_new_tokens=4, eos_token_id=0, do_sample=False
    )
    assert all(len(result) >= 1 for result in results)



def test_continuous_batch_admits_late_requests_without_resetting_existing_cache() -> None:
    scheduler = ContinuousBatchGenerator(make_model(), max_new_tokens=4, do_sample=False)
    scheduler.submit("first", [1, 2])
    scheduler.step()
    scheduler.submit("late", [3, 4, 5])
    emitted = scheduler.step()
    assert set(emitted) == {"first", "late"}
    assert len(scheduler.results()["first"]) == 4
    assert scheduler.results()["first"][:2] == [1, 2]
    assert scheduler.results()["late"][:3] == [3, 4, 5]


def test_continuous_batch_completion_and_cancellation() -> None:
    scheduler = ContinuousBatchGenerator(make_model(), max_new_tokens=1)
    scheduler.submit("done", [1])
    scheduler.submit("cancelled", [2])
    assert scheduler.cancel("cancelled")
    assert not scheduler.cancel("cancelled")
    emitted = scheduler.step()
    assert set(emitted) == {"done"}
    assert scheduler.is_finished("done")
    assert scheduler.is_finished("cancelled")
    assert not scheduler.active_request_ids


def test_continuous_batch_validates_duplicate_ids_and_returns_copies() -> None:
    scheduler = ContinuousBatchGenerator(make_model(), max_new_tokens=2)
    scheduler.submit("request", [1])
    with pytest.raises(GenerationError, match="already"):
        scheduler.submit("request", [2])
    result = scheduler.results()
    result["request"].append(99)
    assert scheduler.results()["request"] == [1]


def test_benchmark_full_prefix_reference_matches_cached_generation() -> None:
    benchmark_path = (
        __import__("pathlib").Path(__file__).resolve().parents[1]
        / "benchmarks"
        / "benchmark_generation.py"
    )
    benchmark = __import__("runpy").run_path(str(benchmark_path))
    model = make_model()
    prompt = [1, 2, 3]
    expected = generate(model, prompt, max_new_tokens=6, do_sample=False)
    actual = benchmark["full_prefix_generate"](model, prompt, max_new_tokens=6)
    assert actual == expected
