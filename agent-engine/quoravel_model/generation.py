"""Autoregressive token generation for the native Transformer reference model."""
from __future__ import annotations

import math
import random
from collections.abc import Iterator, Sequence
from dataclasses import dataclass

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


@dataclass(slots=True)
class _ContinuousRequest:
    tokens: list[int]
    context: list[int]
    cache: list
    logits: object | None
    generator: random.Random
    generated_count: int = 0
    finished: bool = False


class ContinuousBatchGenerator:
    """Continuous scheduler with one independent KV cache per active request.

    Requests can join between calls to step(). Each step advances every active
    request by at most one token. Execution is scheduled per sequence; it is
    not yet fused into batched tensor kernels.
    """

    def __init__(
        self,
        model: TransformerLanguageModel,
        *,
        max_new_tokens: int,
        eos_token_id: int | None = None,
        do_sample: bool = False,
        temperature: float = 1.0,
        top_k: int | None = None,
        seed: int = 0,
    ) -> None:
        if not isinstance(model, TransformerLanguageModel):
            raise TypeError("model must be a TransformerLanguageModel")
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
        self.model = model
        self.max_new_tokens = max_new_tokens
        self.eos_token_id = eos_token_id
        self.do_sample = do_sample
        self.temperature = temperature
        self.top_k = top_k
        self.seed = seed
        self._requests: dict[str, _ContinuousRequest] = {}

    def submit(self, request_id: str, prompt_ids: Sequence[int]) -> None:
        """Admit a request with a unique ID and prefill its own KV cache."""
        if not isinstance(request_id, str) or not request_id.strip():
            raise GenerationError("request_id must be a non-empty string")
        if request_id in self._requests:
            raise GenerationError("request_id has already been submitted")
        if not isinstance(prompt_ids, (list, tuple)) or not prompt_ids:
            raise GenerationError("prompt_ids must be a non-empty list or tuple")
        if any(
            isinstance(token, bool) or not isinstance(token, int)
            or not 0 <= token < self.model.vocab_size
            for token in prompt_ids
        ):
            raise GenerationError("prompt contains a token outside the model vocabulary")
        tokens = list(prompt_ids)
        context = tokens[-self.model.max_length:]
        cache = self.model.create_kv_cache()
        logits = None
        if self.max_new_tokens:
            for position, token_id in enumerate(context):
                logits = self.model.forward_step(token_id, position=position, cache=cache)
        self._requests[request_id] = _ContinuousRequest(
            tokens=tokens,
            context=context,
            cache=cache,
            logits=logits,
            generator=random.Random(self.seed + len(self._requests)),
            finished=self.max_new_tokens == 0,
        )

    def step(self) -> dict[str, int]:
        """Advance every active request once and return newly emitted token IDs."""
        emitted: dict[str, int] = {}
        for request_id, request in self._requests.items():
            if request.finished:
                continue
            token = _next_token(
                request.logits.data.data, generator=request.generator,
                do_sample=self.do_sample, temperature=self.temperature, top_k=self.top_k,
            )
            request.tokens.append(token)
            request.generated_count += 1
            emitted[request_id] = token
            if token == self.eos_token_id or request.generated_count >= self.max_new_tokens:
                request.finished = True
                continue
            if len(request.context) < self.model.max_length:
                request.context.append(token)
                request.logits = self.model.forward_step(
                    token, position=len(request.context) - 1, cache=request.cache
                )
            else:
                request.context = request.tokens[-self.model.max_length:]
                request.cache = self.model.create_kv_cache()
                for position, token_id in enumerate(request.context):
                    request.logits = self.model.forward_step(
                        token_id, position=position, cache=request.cache
                    )
        return emitted

    def cancel(self, request_id: str) -> bool:
        """Cancel an active request; return False if it is unknown or finished."""
        request = self._requests.get(request_id)
        if request is None or request.finished:
            return False
        request.finished = True
        return True

    def is_finished(self, request_id: str) -> bool:
        if request_id not in self._requests:
            raise KeyError(request_id)
        return self._requests[request_id].finished

    @property
    def active_request_ids(self) -> tuple[str, ...]:
        return tuple(
            request_id for request_id, request in self._requests.items()
            if not request.finished
        )

    def results(self) -> dict[str, list[int]]:
        """Return defensive copies of prompt-plus-generated tokens."""
        return {
            request_id: list(request.tokens)
            for request_id, request in self._requests.items()
        }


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
    """Generate variable-length prompts with independent per-sequence KV caches."""
    if not isinstance(prompts, (list, tuple)) or not prompts:
        raise GenerationError("prompts must be a non-empty batch")
    scheduler = ContinuousBatchGenerator(
        model, max_new_tokens=max_new_tokens, eos_token_id=eos_token_id,
        do_sample=do_sample, temperature=temperature, top_k=top_k, seed=seed,
    )
    for index, prompt in enumerate(prompts):
        scheduler.submit(str(index), prompt)
    while scheduler.active_request_ids:
        scheduler.step()
    results = scheduler.results()
    return [results[str(index)] for index in range(len(prompts))]
