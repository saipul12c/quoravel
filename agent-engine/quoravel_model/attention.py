"""Causal multi-head self-attention for the Quoravel CPU reference engine."""
from __future__ import annotations

import math
from collections.abc import Sequence
from dataclasses import dataclass, field

from .nn import Linear
from .tensor import Tensor
from .tensor_autograd import TensorValue


class AttentionError(ValueError):
    """Raised when attention dimensions or masks are invalid."""


@dataclass(slots=True)
class AttentionKVCache:
    """Per-layer projected keys and values accumulated during inference."""

    keys: list[tuple[float, ...]] = field(default_factory=list)
    values: list[tuple[float, ...]] = field(default_factory=list)

    def __len__(self) -> int:
        return len(self.keys)



def _attention(
    query: TensorValue,
    key: TensorValue,
    value: TensorValue,
    *,
    batch_size: int,
    sequence_length: int,
    num_heads: int,
    attention_mask: Sequence[Sequence[int]] | None,
) -> TensorValue:
    if query.data.shape != key.data.shape or query.data.shape != value.data.shape:
        raise AttentionError("query, key, and value shapes must match")
    if query.data.ndim != 2:
        raise AttentionError("attention inputs must be rank-two flattened sequences")
    rows, model_dim = query.data.shape
    if rows != batch_size * sequence_length or model_dim % num_heads:
        raise AttentionError("attention dimensions do not match batch, sequence, and heads")
    head_dim = model_dim // num_heads
    if attention_mask is None:
        valid_keys = [[1] * sequence_length for _ in range(batch_size)]
    else:
        if not isinstance(attention_mask, (list, tuple)) or len(attention_mask) != batch_size:
            raise AttentionError("attention_mask must contain one row per batch item")
        valid_keys = []
        for row in attention_mask:
            if not isinstance(row, (list, tuple)) or len(row) != sequence_length:
                raise AttentionError("attention_mask rows must match sequence_length")
            if any(type(item) is not int or item not in (0, 1) for item in row):
                raise AttentionError("attention_mask values must be integer 0 or 1")
            valid_keys.append(list(row))

    # Causal attention needs only the lower triangle, so avoid storing the
    # unused upper half of the B*H*S*S probability matrix.
    triangular_size = sequence_length * (sequence_length + 1) // 2
    probabilities = [0.0] * (batch_size * num_heads * triangular_size)
    output = [0.0] * (rows * model_dim)
    scale = 1.0 / math.sqrt(head_dim)
    valid_sources = [
        tuple(source for source, is_valid in enumerate(row) if is_valid)
        for row in valid_keys
    ]

    def probability_index(batch: int, head: int, target: int, source: int) -> int:
        triangle_offset = target * (target + 1) // 2 + source
        return (batch * num_heads + head) * triangular_size + triangle_offset

    for batch in range(batch_size):
        for head in range(num_heads):
            offset = head * head_dim
            for target in range(sequence_length):
                target_row = batch * sequence_length + target
                if not valid_keys[batch][target]:
                    continue
                sources = [
                    source for source in valid_sources[batch] if source <= target
                ]
                if not sources:
                    continue
                scores: list[tuple[int, float]] = []
                for source in sources:
                    source_row = batch * sequence_length + source
                    score = sum(
                        query.data.data[target_row * model_dim + offset + dim]
                        * key.data.data[source_row * model_dim + offset + dim]
                        for dim in range(head_dim)
                    ) * scale
                    scores.append((source, score))
                maximum = max(score for _, score in scores)
                exponentials = [(source, math.exp(score - maximum)) for source, score in scores]
                denominator = sum(item for _, item in exponentials)
                for source, exponential in exponentials:
                    probability = exponential / denominator
                    probabilities[probability_index(batch, head, target, source)] = probability
                    source_row = batch * sequence_length + source
                    for dim in range(head_dim):
                        output[target_row * model_dim + offset + dim] += (
                            probability * value.data.data[source_row * model_dim + offset + dim]
                        )

    result = TensorValue(
        Tensor.from_data(output, (rows, model_dim)),
        _children=(query, key, value),
    )

    def backward() -> None:
        query_gradient = [0.0] * query.data.size
        key_gradient = [0.0] * key.data.size
        value_gradient = [0.0] * value.data.size
        for batch in range(batch_size):
            for head in range(num_heads):
                offset = head * head_dim
                for target in range(sequence_length):
                    target_row = batch * sequence_length + target
                    if not valid_keys[batch][target]:
                        continue
                    sources = [
                        source for source in valid_sources[batch] if source <= target
                    ]
                    if not sources:
                        continue
                    p_values = [
                        probabilities[probability_index(batch, head, target, source)]
                        for source in sources
                    ]
                    d_probability: list[float] = []
                    for source in sources:
                        source_row = batch * sequence_length + source
                        d_probability.append(sum(
                            result.grad.data[target_row * model_dim + offset + dim]
                            * value.data.data[source_row * model_dim + offset + dim]
                            for dim in range(head_dim)
                        ))
                    weighted = sum(p * dp for p, dp in zip(p_values, d_probability, strict=True))
                    for source, probability, dp in zip(
                        sources, p_values, d_probability, strict=True
                    ):
                        source_row = batch * sequence_length + source
                        d_score = probability * (dp - weighted) * scale
                        for dim in range(head_dim):
                            q_index = target_row * model_dim + offset + dim
                            k_index = source_row * model_dim + offset + dim
                            v_index = source_row * model_dim + offset + dim
                            upstream = result.grad.data[q_index]
                            value_gradient[v_index] += probability * upstream
                            query_gradient[q_index] += d_score * key.data.data[k_index]
                            key_gradient[k_index] += d_score * query.data.data[q_index]
        query._accumulate(Tensor.from_data(query_gradient, query.data.shape))
        key._accumulate(Tensor.from_data(key_gradient, key.data.shape))
        value._accumulate(Tensor.from_data(value_gradient, value.data.shape))

    result._backward = backward
    return result


class MultiHeadSelfAttention:
    """Causal multi-head self-attention over flattened (batch*sequence, dim) inputs."""

    def __init__(self, model_dim: int, num_heads: int, *, seed: int = 0) -> None:
        if isinstance(model_dim, bool) or not isinstance(model_dim, int) or model_dim <= 0:
            raise AttentionError("model_dim must be a positive integer")
        if isinstance(num_heads, bool) or not isinstance(num_heads, int) or num_heads <= 0:
            raise AttentionError("num_heads must be a positive integer")
        if model_dim % num_heads:
            raise AttentionError("model_dim must be divisible by num_heads")
        self.model_dim = model_dim
        self.num_heads = num_heads
        self.query = Linear(model_dim, model_dim, seed=seed)
        self.key = Linear(model_dim, model_dim, seed=seed + 1)
        self.value = Linear(model_dim, model_dim, seed=seed + 2)
        self.output = Linear(model_dim, model_dim, seed=seed + 3)

    def __call__(
        self,
        inputs: TensorValue,
        *,
        batch_size: int,
        sequence_length: int,
        attention_mask: Sequence[Sequence[int]] | None = None,
    ) -> TensorValue:
        if not isinstance(inputs, TensorValue):
            raise TypeError("attention input must be a TensorValue")
        if inputs.data.shape != (batch_size * sequence_length, self.model_dim):
            raise AttentionError("input shape does not match batch, sequence, and model dimensions")
        query = self.query(inputs)
        key = self.key(inputs)
        value = self.value(inputs)
        attended = _attention(
            query, key, value,
            batch_size=batch_size,
            sequence_length=sequence_length,
            num_heads=self.num_heads,
            attention_mask=attention_mask,
        )
        return self.output(attended)

    def forward_step(
        self,
        inputs: TensorValue,
        cache: AttentionKVCache,
    ) -> TensorValue:
        """Apply one-token causal attention and append projected K/V to cache."""
        if not isinstance(inputs, TensorValue) or inputs.data.shape != (1, self.model_dim):
            raise AttentionError("cached attention input must have shape (1, model_dim)")
        if not isinstance(cache, AttentionKVCache):
            raise TypeError("cache must be an AttentionKVCache")
        if len(cache.keys) != len(cache.values):
            raise AttentionError("attention cache keys and values have different lengths")
        if any(len(row) != self.model_dim for row in (*cache.keys, *cache.values)):
            raise AttentionError("attention cache contains an invalid projection width")

        query = self.query(inputs).data.data
        key = tuple(self.key(inputs).data.data)
        value = tuple(self.value(inputs).data.data)
        cache.keys.append(key)
        cache.values.append(value)

        head_dim = self.model_dim // self.num_heads
        scale = 1.0 / math.sqrt(head_dim)
        output = [0.0] * self.model_dim
        for head in range(self.num_heads):
            offset = head * head_dim
            scores = [
                sum(query[offset + dim] * cached[offset + dim] for dim in range(head_dim)) * scale
                for cached in cache.keys
            ]
            maximum = max(scores)
            weights = [math.exp(score - maximum) for score in scores]
            denominator = sum(weights)
            for source, weight in enumerate(weights):
                probability = weight / denominator
                cached_value = cache.values[source]
                for dim in range(head_dim):
                    output[offset + dim] += probability * cached_value[offset + dim]

        attended = TensorValue(Tensor.from_data(output, (1, self.model_dim)))
        return self.output(attended)

    def parameters(self):
        return (
            *self.query.parameters(),
            *self.key.parameters(),
            *self.value.parameters(),
            *self.output.parameters(),
        )
