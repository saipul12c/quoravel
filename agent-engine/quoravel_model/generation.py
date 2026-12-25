"""Autoregressive token generation for the native Transformer reference model."""
from __future__ import annotations

import math
import random
from collections.abc import Iterator, Sequence

from .transformer import TransformerLanguageModel


class GenerationError(ValueError):
    """Raised when a generation prompt or sampling configuration is invalid."""


def _next_token(scores, *, generator, do_sample, temperature, top_k):
    if not do_sample:
        return max(range(len(scores)), key=lambda index: (scores[index], -index))
    scaled = [score / temperature for score in scores]
    if top_k is not None and top_k < len(scaled):
        allowed = sorted(range(len(scaled)), key=lambda index: (-scaled[index], index))[:top_k]
        allowed_set = set(allowed)
        scaled = [
            score if index in allowed_set else -math.inf
            for index, score in enumerate(scaled)
        ]
    maximum = max(scaled)
    weights = [math.exp(score - maximum) if math.isfinite(score) else 0.0 for score in scaled]
    total = sum(weights)
    if not math.isfinite(total) or total <= 0:
        raise GenerationError("sampling distribution is invalid")
    threshold = generator.random() * total
    cumulative = 0.0
    for index, weight in enumerate(weights):
        cumulative += weight
        if threshold < cumulative:
            return index
    return len(weights) - 1


def generate_tokens(
    model: TransformerLanguageModel,
    prompt_ids: Sequence[int],
    *,
    max_new_tokens: int,
    eos_token_id: int | None = None,
    do_sample: bool = True,
    temperature: float = 1.0,
    top_k: int | None = None,
    seed: int = 0,
) -> Iterator[int]:
    """Yield token IDs incrementally with per-layer key/value caching.

    The prompt is prefetched once. Each subsequent token appends one projected
    key/value pair per layer. A full cache is rebuilt from the retained sliding
    window when the context limit is reached.
    """
    if not isinstance(model, TransformerLanguageModel):
        raise TypeError("model must be a TransformerLanguageModel")
    if not isinstance(prompt_ids, (list, tuple)) or not prompt_ids:
        raise GenerationError("prompt_ids must be a non-empty list or tuple")
    if any(
        isinstance(token, bool) or not isinstance(token, int)
        or not 0 <= token < model.vocab_size
        for token in prompt_ids
    ):
        raise GenerationError("prompt contains a token outside the model vocabulary")
    if (
        isinstance(max_new_tokens, bool) or not isinstance(max_new_tokens, int)
        or max_new_tokens < 0
    ):
        raise GenerationError("max_new_tokens must be a non-negative integer")
    if not isinstance(do_sample, bool):
        raise TypeError("do_sample must be a boolean")
    if isinstance(seed, bool) or not isinstance(seed, int):
        raise TypeError("seed must be an integer")
    if isinstance(temperature, bool) or not isinstance(temperature, (int, float)):
        raise GenerationError("temperature must be a finite positive number")
    temperature = float(temperature)
    if not math.isfinite(temperature) or temperature <= 0:
        raise GenerationError("temperature must be a finite positive number")
    if top_k is not None and (
        isinstance(top_k, bool) or not isinstance(top_k, int)
        or not 1 <= top_k <= model.vocab_size
    ):
        raise GenerationError("top_k must be between 1 and vocab_size")
    if eos_token_id is not None and (
        isinstance(eos_token_id, bool) or not isinstance(eos_token_id, int)
        or not 0 <= eos_token_id < model.vocab_size
    ):
        raise GenerationError("eos_token_id must be a valid vocabulary token ID")

    generated = list(prompt_ids)
    if max_new_tokens == 0:
        return
    context = generated[-model.max_length:]
    cache = model.create_kv_cache()
    logits = None
    for position, token_id in enumerate(context):
        logits = model.forward_step(token_id, position=position, cache=cache)

    generator = random.Random(seed)
    for _ in range(max_new_tokens):
        next_token = _next_token(
            logits.data.data, generator=generator, do_sample=do_sample,
            temperature=temperature, top_k=top_k,
        )
        generated.append(next_token)
        yield next_token
        if eos_token_id is not None and next_token == eos_token_id:
            break
        if len(context) < model.max_length:
            context.append(next_token)
            logits = model.forward_step(next_token, position=len(context) - 1, cache=cache)
        else:
            context = generated[-model.max_length:]
            cache = model.create_kv_cache()
            for position, token_id in enumerate(context):
                logits = model.forward_step(token_id, position=position, cache=cache)
    return


def generate(
    model: TransformerLanguageModel,
    prompt_ids: Sequence[int],
    *,
    max_new_tokens: int,
    eos_token_id: int | None = None,
    do_sample: bool = True,
    temperature: float = 1.0,
    top_k: int | None = None,
    seed: int = 0,
) -> list[int]:
    """Generate a complete sequence using the incremental token iterator."""
    if not isinstance(prompt_ids, (list, tuple)):
        raise GenerationError("prompt_ids must be a non-empty list or tuple")
    generated = list(prompt_ids)
    generated.extend(generate_tokens(
        model,
        prompt_ids,
        max_new_tokens=max_new_tokens,
        eos_token_id=eos_token_id,
        do_sample=do_sample,
        temperature=temperature,
        top_k=top_k,
        seed=seed,
    ))
    return generated

def generate_batch(
    model: TransformerLanguageModel,
    prompts: Sequence[Sequence[int]],
    *,
    max_new_tokens: int,
    eos_token_id: int | None = None,
    do_sample: bool = False,
    temperature: float = 1.0,
    top_k: int | None = None,
    seed: int = 0,
) -> list[list[int]]:
    """Generate equal-length prompts together, one batched model call per step.

    This throughput-oriented path recomputes retained contexts rather than
    maintaining per-sequence KV caches. Use generate() for single-request latency.
    """
    if not isinstance(model, TransformerLanguageModel):
        raise TypeError("model must be a TransformerLanguageModel")
    if not isinstance(prompts, (list, tuple)) or not prompts:
        raise GenerationError("prompts must be a non-empty batch")
    if any(not isinstance(row, (list, tuple)) or not row for row in prompts):
        raise GenerationError("each prompt must be a non-empty list or tuple")
    prompt_length = len(prompts[0])
    if any(len(row) != prompt_length for row in prompts):
        raise GenerationError("batched prompts must have equal lengths")
    for row in prompts:
        if any(isinstance(token, bool) or not isinstance(token, int)
               or not 0 <= token < model.vocab_size for token in row):
            raise GenerationError("prompt contains a token outside the model vocabulary")
    if (
        isinstance(max_new_tokens, bool)
        or not isinstance(max_new_tokens, int)
        or max_new_tokens < 0
    ):
        raise GenerationError("max_new_tokens must be a non-negative integer")
    if not isinstance(do_sample, bool):
        raise TypeError("do_sample must be a boolean")
    if isinstance(seed, bool) or not isinstance(seed, int):
        raise TypeError("seed must be an integer")
    if isinstance(temperature, bool) or not isinstance(temperature, (int, float)):
        raise GenerationError("temperature must be a finite positive number")
    temperature = float(temperature)
    if not math.isfinite(temperature) or temperature <= 0:
        raise GenerationError("temperature must be a finite positive number")
    if top_k is not None and (
        isinstance(top_k, bool) or not isinstance(top_k, int)
        or not 1 <= top_k <= model.vocab_size
    ):
        raise GenerationError("top_k must be between 1 and vocab_size")
    if eos_token_id is not None and (
        isinstance(eos_token_id, bool) or not isinstance(eos_token_id, int)
        or not 0 <= eos_token_id < model.vocab_size
    ):
        raise GenerationError("eos_token_id must be a valid vocabulary token ID")

    results = [list(row) for row in prompts]
    working = [list(row[-model.max_length:]) for row in prompts]
    generators = [random.Random(seed + index) for index in range(len(prompts))]
    finished = [False] * len(prompts)
    for _ in range(max_new_tokens):
        logits = model(working).data.data
        sequence_length = len(working[0])
        next_tokens: list[int] = []
        for index in range(len(prompts)):
            if finished[index]:
                next_tokens.append(working[index][-1])
                continue
            start = (index * sequence_length + sequence_length - 1) * model.vocab_size
            scores = logits[start:start + model.vocab_size]
            token = _next_token(
                scores, generator=generators[index], do_sample=do_sample,
                temperature=temperature, top_k=top_k,
            )
            next_tokens.append(token)
            results[index].append(token)
            if eos_token_id is not None and token == eos_token_id:
                finished[index] = True
        if all(finished):
            break
        for index, token in enumerate(next_tokens):
            working[index].append(token)
            if len(working[index]) > model.max_length:
                del working[index][0]
    return results
