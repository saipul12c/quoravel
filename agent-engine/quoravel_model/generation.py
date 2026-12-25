"""Autoregressive token generation for the native Transformer reference model."""
from __future__ import annotations

import math
import random
from collections.abc import Sequence

from .transformer import TransformerLanguageModel


class GenerationError(ValueError):
    """Raised when a generation prompt or sampling configuration is invalid."""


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
    """Generate token IDs autoregressively and return prompt plus continuation.

    This correctness-first implementation recomputes the full context for each
    token; it does not yet implement a KV cache or streaming decoder.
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
    generator = random.Random(seed)
    for _ in range(max_new_tokens):
        context = generated[-model.max_length :]
        logits = model([context]).data
        row_start = (len(context) - 1) * model.vocab_size
        scores = list(logits.data[row_start : row_start + model.vocab_size])
        if not do_sample:
            next_token = max(range(len(scores)), key=lambda index: (scores[index], -index))
        else:
            scaled = [score / temperature for score in scores]
            if top_k is not None and top_k < len(scaled):
                allowed = sorted(
                    range(len(scaled)), key=lambda index: (-scaled[index], index)
                )[:top_k]
                allowed_set = set(allowed)
                scaled = [
                    score if index in allowed_set else -math.inf
                    for index, score in enumerate(scaled)
                ]
            maximum = max(scaled)
            weights = [
                math.exp(score - maximum) if math.isfinite(score) else 0.0
                for score in scaled
            ]
            total = sum(weights)
            if not math.isfinite(total) or total <= 0:
                raise GenerationError("sampling distribution is invalid")
            threshold = generator.random() * total
            cumulative = 0.0
            next_token = len(weights) - 1
            for index, weight in enumerate(weights):
                cumulative += weight
                if threshold < cumulative:
                    next_token = index
                    break
        generated.append(next_token)
        if eos_token_id is not None and next_token == eos_token_id:
            break
    return generated
