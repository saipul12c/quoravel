"""Decoder-only Transformer language model built from native Quoravel primitives."""
from __future__ import annotations

import math
from collections.abc import Sequence

from .attention import AttentionError, AttentionKVCache, MultiHeadSelfAttention
from .language_model import LanguageModelError, SinusoidalPositionalEncoding, TokenEmbedding
from .nn import Linear, ReLU
from .optim import Parameter
from .tensor import Tensor
from .tensor_autograd import TensorValue


class TransformerError(ValueError):
    """Raised when a Transformer configuration or input is invalid."""


class LayerNorm:
    """Trainable per-token layer normalization over the final feature dimension."""

    def __init__(self, model_dim: int, *, epsilon: float = 1e-5) -> None:
        if isinstance(model_dim, bool) or not isinstance(model_dim, int) or model_dim <= 0:
            raise TransformerError("model_dim must be a positive integer")
        if isinstance(epsilon, bool) or not isinstance(epsilon, (int, float)):
            raise TransformerError("epsilon must be a positive finite number")
        if not math.isfinite(epsilon) or epsilon <= 0:
            raise TransformerError("epsilon must be a positive finite number")
        self.model_dim = model_dim
        self.epsilon = float(epsilon)
        self.weight = Parameter(Tensor.ones((model_dim,)))
        self.bias = Parameter(Tensor.zeros((model_dim,)))

    def __call__(self, inputs: TensorValue) -> TensorValue:
        if not isinstance(inputs, TensorValue) or inputs.data.ndim != 2:
            raise TransformerError("LayerNorm input must be a rank-two TensorValue")
        rows, width = inputs.data.shape
        if width != self.model_dim:
            raise TransformerError("LayerNorm input width does not match model_dim")
        normalized: list[float] = []
        inverse_stds: list[float] = []
        for row in range(rows):
            values = inputs.data.data[row * width:(row + 1) * width]
            mean = sum(values) / width
            variance = sum((value - mean) ** 2 for value in values) / width
            inverse_std = 1.0 / math.sqrt(variance + self.epsilon)
            inverse_stds.append(inverse_std)
            normalized.extend((value - mean) * inverse_std for value in values)
        output = [
            normalized[row * width + column] * self.weight.data.data[column]
            + self.bias.data.data[column]
            for row in range(rows) for column in range(width)
        ]
        result = TensorValue(
            Tensor.from_data(output, (rows, width)),
            _children=(inputs, self.weight, self.bias),
        )

        def backward() -> None:
            input_gradient = [0.0] * (rows * width)
            weight_gradient = [0.0] * width
            bias_gradient = [0.0] * width
            for row in range(rows):
                start = row * width
                upstream = result.grad.data[start:start + width]
                norm = normalized[start:start + width]
                scaled = [
                    upstream[column] * self.weight.data.data[column]
                    for column in range(width)
                ]
                sum_scaled = sum(scaled)
                sum_scaled_norm = sum(
                    scaled[column] * norm[column] for column in range(width)
                )
                inverse_std = inverse_stds[row]
                for column in range(width):
                    input_gradient[start + column] = (
                        inverse_std / width
                        * (width * scaled[column] - sum_scaled - norm[column] * sum_scaled_norm)
                    )
                    weight_gradient[column] += upstream[column] * norm[column]
                    bias_gradient[column] += upstream[column]
            inputs._accumulate(Tensor.from_data(input_gradient, inputs.data.shape))
            self.weight._accumulate(Tensor.from_data(weight_gradient, self.weight.data.shape))
            self.bias._accumulate(Tensor.from_data(bias_gradient, self.bias.data.shape))

        result._backward = backward
        return result

    def parameters(self):
        return (self.weight, self.bias)


class TransformerDecoderBlock:
    """Pre-normalized causal attention and feed-forward residual block."""

    def __init__(
        self,
        model_dim: int,
        num_heads: int,
        feed_forward_dim: int,
        *,
        seed: int = 0,
    ) -> None:
        if (
            isinstance(feed_forward_dim, bool)
            or not isinstance(feed_forward_dim, int)
            or feed_forward_dim <= 0
        ):
            raise TransformerError("feed_forward_dim must be a positive integer")
        self.norm_attention = LayerNorm(model_dim)
        self.attention = MultiHeadSelfAttention(model_dim, num_heads, seed=seed)
        self.norm_feed_forward = LayerNorm(model_dim)
        self.feed_forward_in = Linear(model_dim, feed_forward_dim, seed=seed + 4)
        self.activation = ReLU()
        self.feed_forward_out = Linear(feed_forward_dim, model_dim, seed=seed + 5)

    def __call__(
        self,
        inputs: TensorValue,
        *,
        batch_size: int,
        sequence_length: int,
        attention_mask: Sequence[Sequence[int]] | None = None,
    ) -> TensorValue:
        normalized = self.norm_attention(inputs)
        attended = self.attention(
            normalized,
            batch_size=batch_size,
            sequence_length=sequence_length,
            attention_mask=attention_mask,
        )
        residual = inputs + attended
        hidden = self.norm_feed_forward(residual)
        feed_forward = self.feed_forward_out(self.activation(self.feed_forward_in(hidden)))
        return residual + feed_forward

    def forward_step(
        self,
        inputs: TensorValue,
        cache: AttentionKVCache,
    ) -> TensorValue:
        """Run one token through this block using incremental attention."""
        normalized = self.norm_attention(inputs)
        attended = self.attention.forward_step(normalized, cache)
        residual = inputs + attended
        hidden = self.norm_feed_forward(residual)
        feed_forward = self.feed_forward_out(self.activation(self.feed_forward_in(hidden)))
        return residual + feed_forward

    def parameters(self):
        return (
            *self.norm_attention.parameters(),
            *self.attention.parameters(),
            *self.norm_feed_forward.parameters(),
            *self.feed_forward_in.parameters(),
            *self.feed_forward_out.parameters(),
        )


class TransformerLanguageModel:
    """Small decoder-only Transformer with tied-shape-independent token embeddings.

    This CPU reference model is intended for correctness experiments and tiny
    corpora. It is not a pretrained model or a high-performance inference engine.
    """

    def __init__(
        self,
        vocab_size: int,
        model_dim: int,
        num_heads: int,
        num_layers: int,
        feed_forward_dim: int,
        max_length: int,
        *,
        padding_idx: int | None = None,
        seed: int = 0,
    ) -> None:
        for name, value in (
            ("num_layers", num_layers),
            ("max_length", max_length),
        ):
            if isinstance(value, bool) or not isinstance(value, int) or value <= 0:
                raise TransformerError(f"{name} must be a positive integer")
        try:
            self.embedding = TokenEmbedding(
                vocab_size, model_dim, padding_idx=padding_idx, seed=seed
            )
            self.position = SinusoidalPositionalEncoding(max_length, model_dim)
            self.blocks = tuple(
                TransformerDecoderBlock(
                    model_dim, num_heads, feed_forward_dim, seed=seed + 10 * index
                )
                for index in range(num_layers)
            )
            self.final_norm = LayerNorm(model_dim)
            self.language_head = Linear(model_dim, vocab_size, seed=seed + 1000)
        except (LanguageModelError, AttentionError) as error:
            raise TransformerError(str(error)) from error
        self.vocab_size = vocab_size
        self.model_dim = model_dim
        self.num_heads = num_heads
        self.num_layers = num_layers
        self.feed_forward_dim = feed_forward_dim
        self.max_length = max_length
        self.padding_idx = padding_idx

    def __call__(
        self,
        token_ids: Sequence[Sequence[int]],
        *,
        attention_mask: Sequence[Sequence[int]] | None = None,
    ) -> TensorValue:
        if not isinstance(token_ids, (list, tuple)) or not token_ids:
            raise TransformerError("token_ids must be a non-empty batch")
        batch_size = len(token_ids)
        if any(not isinstance(row, (list, tuple)) or not row for row in token_ids):
            raise TransformerError("token sequences must be non-empty lists or tuples")
        sequence_length = len(token_ids[0])
        if any(len(row) != sequence_length for row in token_ids):
            raise TransformerError("token sequences must have equal lengths")
        if sequence_length > self.max_length:
            raise TransformerError("sequence_length exceeds model max_length")
        hidden = self.embedding(token_ids)
        hidden = self.position(
            hidden, batch_size=batch_size, sequence_length=sequence_length
        )
        for block in self.blocks:
            hidden = block(
                hidden,
                batch_size=batch_size,
                sequence_length=sequence_length,
                attention_mask=attention_mask,
            )
        return self.language_head(self.final_norm(hidden))

    def create_kv_cache(self) -> list[AttentionKVCache]:
        """Create an independent key/value cache for each decoder layer."""
        return [AttentionKVCache() for _ in self.blocks]

    def forward_step(
        self,
        token_id: int,
        *,
        position: int,
        cache: Sequence[AttentionKVCache],
    ) -> TensorValue:
        """Return one-token logits while extending the per-layer KV cache."""
        if isinstance(token_id, bool) or not isinstance(token_id, int):
            raise TransformerError("token_id must be an integer")
        if not 0 <= token_id < self.vocab_size:
            raise TransformerError("token_id is outside the model vocabulary")
        if isinstance(position, bool) or not isinstance(position, int) or position < 0:
            raise TransformerError("position must be a non-negative integer")
        if position >= self.max_length:
            raise TransformerError("position exceeds model max_length")
        if not isinstance(cache, (list, tuple)) or len(cache) != self.num_layers:
            raise TransformerError("cache must contain one entry per decoder layer")
        if any(not isinstance(item, AttentionKVCache) or len(item) != position for item in cache):
            raise TransformerError("cache length must match the requested position")
        hidden = self.embedding([[token_id]])
        hidden = self.position(hidden, batch_size=1, sequence_length=1, position_offset=position)
        for block, layer_cache in zip(self.blocks, cache, strict=True):
            hidden = block.forward_step(hidden, layer_cache)
        return self.language_head(self.final_norm(hidden))

    def parameters(self):
        return (
            *self.embedding.parameters(),
            *(parameter for block in self.blocks for parameter in block.parameters()),
            *self.final_norm.parameters(),
            *self.language_head.parameters(),
        )
