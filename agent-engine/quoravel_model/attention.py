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


def _fused_qkv_projection(
    inputs: TensorValue,
    query_layer: Linear,
    key_layer: Linear,
    value_layer: Linear,
) -> tuple[TensorValue, TensorValue, TensorValue]:
    """Project Q/K/V with one wide matrix multiply while retaining legacy parameters."""
    layers = (query_layer, key_layer, value_layer)
    if any(layer.in_features != query_layer.in_features for layer in layers):
        raise AttentionError("Q/K/V projection input dimensions must match")
    if any(layer.out_features != query_layer.out_features for layer in layers):
        raise AttentionError("Q/K/V projection output dimensions must match")
    if any(layer.bias is None for layer in layers):
        raise AttentionError("fused Q/K/V projection requires bias-enabled Linear layers")
    if inputs.data.ndim != 2 or inputs.data.shape[1] != query_layer.in_features:
        raise AttentionError("fused Q/K/V input shape does not match projection dimensions")

    rows, input_width = inputs.data.shape
    output_width = query_layer.out_features
    combined_width = output_width * 3
    weights = tuple(layer.weight for layer in layers)
    biases = tuple(layer.bias for layer in layers)
    projected_data = [
        biases[part].data.data[column]
        for _row in range(rows)
        for part in range(3)
        for column in range(output_width)
    ]
    # Compute all three projections in one row/input traversal. This avoids
    # materializing a concatenated weight matrix on every forward pass.
    for row in range(rows):
        input_offset = row * input_width
        output_offset = row * combined_width
        for index in range(input_width):
            input_value = inputs.data.data[input_offset + index]
            for part in range(3):
                weight_offset = index * output_width
                part_offset = output_offset + part * output_width
                weight_data = weights[part].data.data
                for column in range(output_width):
                    projected_data[part_offset + column] += (
                        input_value * weight_data[weight_offset + column]
                    )
    projected_data_tensor = Tensor.from_data(
        projected_data, (rows, combined_width)
    )
    fused = TensorValue(projected_data_tensor, _children=(inputs, *weights, *biases))

    def backward() -> None:
        input_gradient = [0.0] * inputs.data.size
        weight_gradients = [[0.0] * weight.data.size for weight in weights]
        bias_gradients = [[0.0] * output_width for _ in range(3)]
        for row in range(rows):
            for part in range(3):
                for column in range(output_width):
                    combined_column = part * output_width + column
                    upstream = fused.grad.data[row * combined_width + combined_column]
                    bias_gradients[part][column] += upstream
                    for index in range(input_width):
                        input_gradient[row * input_width + index] += (
                            upstream * weights[part].data.data[index * output_width + column]
                        )
                        weight_gradients[part][index * output_width + column] += (
                            inputs.data.data[row * input_width + index] * upstream
                        )
        inputs._accumulate(Tensor.from_data(input_gradient, inputs.data.shape))
        for part in range(3):
            weights[part]._accumulate(
                Tensor.from_data(weight_gradients[part], weights[part].data.shape)
            )
            biases[part]._accumulate(
                Tensor.from_data(bias_gradients[part], biases[part].data.shape)
            )

    fused._backward = backward
    outputs = []
    for part in range(3):
        start = part * output_width
        data = Tensor.from_data(
            (
                fused.data.data[row * combined_width + start + column]
                for row in range(rows)
                for column in range(output_width)
            ),
            (rows, output_width),
        )
        result = TensorValue(data, _children=(fused,))

        def split_backward(
            part_index: int = part,
            output_value: TensorValue = result,
        ) -> None:
            gradient = [0.0] * fused.data.size
            offset = part_index * output_width
            for row in range(rows):
                for column in range(output_width):
                    gradient[row * combined_width + offset + column] = (
                        output_value.grad.data[row * output_width + column]
                    )
            fused._accumulate(Tensor.from_data(gradient, fused.data.shape))

        result._backward = split_backward
        outputs.append(result)
    return outputs[0], outputs[1], outputs[2]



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
    # Precompute each batch item's causal source windows once. Reusing these
    # compact windows avoids allocating/filtering a source list per query row
    # in both the forward and backward passes.
    causal_sources = [
        [
            tuple(source for source in range(target + 1) if row[source])
            for target in range(sequence_length)
        ]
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
                sources = causal_sources[batch][target]
                if not sources:
                    continue
                scores = [0.0] * len(sources)
                maximum = -math.inf
                for source_index, source in enumerate(sources):
                    source_row = batch * sequence_length + source
                    score = 0.0
                    query_offset = target_row * model_dim + offset
                    key_offset = source_row * model_dim + offset
                    for dim in range(head_dim):
                        score += (
                            query.data.data[query_offset + dim]
                            * key.data.data[key_offset + dim]
                        )
                    score *= scale
                    scores[source_index] = score
                    if score > maximum:
                        maximum = score
                denominator = 0.0
                for index, score in enumerate(scores):
                    scores[index] = math.exp(score - maximum)
                    denominator += scores[index]
                inverse_denominator = 1.0 / denominator
                output_offset = target_row * model_dim + offset
                for source_index, source in enumerate(sources):
                    probability = scores[source_index] * inverse_denominator
                    probabilities[
                        probability_index(batch, head, target, source)
                    ] = probability
                    value_offset = (batch * sequence_length + source) * model_dim + offset
                    for dim in range(head_dim):
                        output[output_offset + dim] += (
                            probability * value.data.data[value_offset + dim]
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
                    sources = causal_sources[batch][target]
                    if not sources:
                        continue
                    probabilities_for_row = [
                        probabilities[
                            probability_index(batch, head, target, source)
                        ]
                        for source in sources
                    ]
                    d_probabilities = [0.0] * len(sources)
                    weighted = 0.0
                    for source_index, source in enumerate(sources):
                        value_offset = (
                            (batch * sequence_length + source) * model_dim + offset
                        )
                        dot = 0.0
                        for dim in range(head_dim):
                            output_gradient = result.grad.data[
                                target_row * model_dim + offset + dim
                            ]
                            dot += output_gradient * value.data.data[value_offset + dim]
                        d_probabilities[source_index] = dot
                        weighted += probabilities_for_row[source_index] * dot
                    query_offset = target_row * model_dim + offset
                    for source_index, source in enumerate(sources):
                        source_offset = (
                            (batch * sequence_length + source) * model_dim + offset
                        )
                        probability = probabilities_for_row[source_index]
                        d_score = (
                            probability * (d_probabilities[source_index] - weighted) * scale
                        )
                        for dim in range(head_dim):
                            query_index = query_offset + dim
                            source_index_flat = source_offset + dim
                            upstream = result.grad.data[query_index]
                            value_gradient[source_index_flat] += probability * upstream
                            query_gradient[query_index] += (
                                d_score * key.data.data[source_index_flat]
                            )
                            key_gradient[source_index_flat] += (
                                d_score * query.data.data[query_index]
                            )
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
        query, key, value = _fused_qkv_projection(
            inputs, self.query, self.key, self.value
        )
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

        query_value, key_value, value_value = _fused_qkv_projection(
            inputs, self.query, self.key, self.value
        )
        query = query_value.data.data
        key = tuple(key_value.data.data)
        value = tuple(value_value.data.data)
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
