"""Early language-model primitives for Quoravel's reference CPU engine."""
from __future__ import annotations

import math
import random
from collections.abc import Sequence
from dataclasses import dataclass

from .optim import Parameter
from .tensor import Tensor
from .tensor_autograd import TensorValue


class LanguageModelError(ValueError):
    """Raised when language-model inputs or configurations are invalid."""


def _validate_token_id(token_id: int, vocab_size: int) -> None:
    if isinstance(token_id, bool) or not isinstance(token_id, int):
        raise LanguageModelError("token IDs must be integers")
    if not 0 <= token_id < vocab_size:
        raise LanguageModelError(f"token ID {token_id} is outside vocabulary range")


class TokenEmbedding:
    """Trainable token lookup table with scatter-add reverse-mode gradients."""

    def __init__(
        self,
        vocab_size: int,
        embedding_dim: int,
        *,
        seed: int = 0,
        padding_idx: int | None = None,
        weight: Tensor | None = None,
    ) -> None:
        for name, value in (("vocab_size", vocab_size), ("embedding_dim", embedding_dim)):
            if isinstance(value, bool) or not isinstance(value, int) or value <= 0:
                raise LanguageModelError(f"{name} must be a positive integer")
        if isinstance(seed, bool) or not isinstance(seed, int):
            raise TypeError("seed must be an integer")
        if padding_idx is not None:
            _validate_token_id(padding_idx, vocab_size)
        if weight is not None and not isinstance(weight, Tensor):
            raise TypeError("weight must be a Tensor")
        if weight is None:
            bound = math.sqrt(3.0 / embedding_dim)
            generator = random.Random(seed)
            weight = Tensor.from_data(
                (generator.uniform(-bound, bound) for _ in range(vocab_size * embedding_dim)),
                (vocab_size, embedding_dim),
            )
        if weight.shape != (vocab_size, embedding_dim):
            raise LanguageModelError(
                f"embedding weight must have shape {(vocab_size, embedding_dim)}"
            )
        self.vocab_size = vocab_size
        self.embedding_dim = embedding_dim
        self.padding_idx = padding_idx
        self.weight = Parameter(weight)

    def __call__(self, token_ids: Sequence[Sequence[int]]) -> TensorValue:
        """Embed a rectangular (batch, sequence) collection as (batch*sequence, dim)."""
        if not isinstance(token_ids, (list, tuple)) or not token_ids:
            raise LanguageModelError("token_ids must be a non-empty rectangular sequence")
        if any(not isinstance(row, (list, tuple)) or not row for row in token_ids):
            raise LanguageModelError("each token sequence must be a non-empty list or tuple")
        sequence_length = len(token_ids[0])
        if any(len(row) != sequence_length for row in token_ids):
            raise LanguageModelError("token sequences must have equal lengths")
        flattened = [token for row in token_ids for token in row]
        for token in flattened:
            _validate_token_id(token, self.vocab_size)

        output = tuple(
            (
                0.0
                if token == self.padding_idx
                else self.weight.data.data[token * self.embedding_dim + column]
            )
            for token in flattened
            for column in range(self.embedding_dim)
        )
        result = TensorValue(
            Tensor.from_data(output, (len(flattened), self.embedding_dim)),
            _children=(self.weight,),
        )

        def backward() -> None:
            gradient = [0.0] * self.weight.data.size
            for row_index, token in enumerate(flattened):
                if token == self.padding_idx:
                    continue
                for column in range(self.embedding_dim):
                    gradient[token * self.embedding_dim + column] += (
                        result.grad.data[row_index * self.embedding_dim + column]
                    )
            self.weight._accumulate(Tensor.from_data(gradient, self.weight.data.shape))

        result._backward = backward
        return result

    def parameters(self) -> tuple[Parameter, ...]:
        """Return the embedding table as the layer's sole trainable parameter."""
        return (self.weight,)


class SinusoidalPositionalEncoding:
    """Deterministic sinusoidal positions added to flattened token embeddings."""

    def __init__(self, max_length: int, embedding_dim: int) -> None:
        for name, value in (("max_length", max_length), ("embedding_dim", embedding_dim)):
            if isinstance(value, bool) or not isinstance(value, int) or value <= 0:
                raise LanguageModelError(f"{name} must be a positive integer")
        self.max_length = max_length
        self.embedding_dim = embedding_dim
        values: list[float] = []
        for position in range(max_length):
            for dimension in range(embedding_dim):
                frequency = 10000.0 ** (-(2 * (dimension // 2)) / embedding_dim)
                angle = position * frequency
                values.append(math.sin(angle) if dimension % 2 == 0 else math.cos(angle))
        self.encoding = Tensor.from_data(values, (max_length, embedding_dim))

    def __call__(
        self,
        inputs: TensorValue,
        *,
        batch_size: int,
        sequence_length: int,
        position_offset: int = 0,
    ) -> TensorValue:
        """Add positions to (batch*sequence, embedding_dim) token embeddings."""
        if not isinstance(inputs, TensorValue):
            raise TypeError("positional encoding input must be a TensorValue")
        if (
            isinstance(batch_size, bool) or not isinstance(batch_size, int)
            or batch_size <= 0
        ):
            raise LanguageModelError("batch_size must be a positive integer")
        if (
            isinstance(sequence_length, bool) or not isinstance(sequence_length, int)
            or sequence_length <= 0
        ):
            raise LanguageModelError("sequence_length must be a positive integer")
        if (
            isinstance(position_offset, bool) or not isinstance(position_offset, int)
            or position_offset < 0
        ):
            raise LanguageModelError("position_offset must be a non-negative integer")
        if position_offset + sequence_length > self.max_length:
            raise LanguageModelError("position range exceeds positional encoding max_length")
        if inputs.data.shape != (batch_size * sequence_length, self.embedding_dim):
            raise LanguageModelError(
                "input shape does not match batch, sequence, and embedding sizes"
            )
        positions = tuple(
            self.encoding.data[position * self.embedding_dim + column]
            for _ in range(batch_size)
            for position in range(position_offset, position_offset + sequence_length)
            for column in range(self.embedding_dim)
        )
        return inputs + TensorValue(Tensor.from_data(positions, inputs.data.shape))


@dataclass(frozen=True, slots=True)
class CausalLMBatch:
    """Shifted next-token examples; zero loss-mask entries are ignored."""

    input_ids: tuple[tuple[int, ...], ...]
    target_ids: tuple[tuple[int, ...], ...]
    loss_mask: tuple[tuple[int, ...], ...]


def make_causal_lm_batch(
    sequences: Sequence[Sequence[int]],
    *,
    block_size: int,
    pad_id: int,
    truncation: bool = False,
) -> CausalLMBatch:
    """Build right-padded inputs and one-token-shifted targets."""
    if not isinstance(sequences, (list, tuple)) or not sequences:
        raise LanguageModelError("sequences must be a non-empty list or tuple")
    if isinstance(block_size, bool) or not isinstance(block_size, int) or block_size <= 0:
        raise LanguageModelError("block_size must be a positive integer")
    if isinstance(pad_id, bool) or not isinstance(pad_id, int) or pad_id < 0:
        raise LanguageModelError("pad_id must be a non-negative integer")
    if not isinstance(truncation, bool):
        raise TypeError("truncation must be a boolean")

    inputs: list[tuple[int, ...]] = []
    targets: list[tuple[int, ...]] = []
    masks: list[tuple[int, ...]] = []
    for sequence in sequences:
        if not isinstance(sequence, (list, tuple)) or len(sequence) < 2:
            raise LanguageModelError("each sequence must contain at least two token IDs")
        if any(
            isinstance(token, bool) or not isinstance(token, int) or token < 0
            for token in sequence
        ):
            raise LanguageModelError("sequence token IDs must be non-negative integers")
        if len(sequence) > block_size + 1:
            if not truncation:
                raise LanguageModelError("sequence exceeds block_size + 1; enable truncation")
            sequence = sequence[: block_size + 1]
        input_row = list(sequence[:-1])
        target_row = list(sequence[1:])
        valid_length = len(target_row)
        inputs.append(tuple(input_row + [pad_id] * (block_size - len(input_row))))
        targets.append(tuple(target_row + [pad_id] * (block_size - len(target_row))))
        masks.append(tuple([1] * valid_length + [0] * (block_size - valid_length)))
    return CausalLMBatch(tuple(inputs), tuple(targets), tuple(masks))


def masked_cross_entropy(
    logits: TensorValue,
    target_ids: Sequence[Sequence[int]],
    loss_mask: Sequence[Sequence[int]],
) -> TensorValue:
    """Stable next-token cross entropy for flattened (batch*sequence, vocab) logits."""
    if not isinstance(logits, TensorValue):
        raise TypeError("logits must be a TensorValue")
    if logits.data.ndim != 2 or logits.data.shape[1] == 0:
        raise LanguageModelError("logits must have shape (positions, non-empty vocabulary)")
    if not isinstance(target_ids, (list, tuple)) or not target_ids:
        raise LanguageModelError("target_ids must be a non-empty rectangular sequence")
    if not isinstance(loss_mask, (list, tuple)) or len(loss_mask) != len(target_ids):
        raise LanguageModelError("loss_mask must have the same batch size as target_ids")
    batch_size = len(target_ids)
    if any(not isinstance(row, (list, tuple)) or not row for row in target_ids):
        raise LanguageModelError("target rows must be non-empty lists or tuples")
    sequence_length = len(target_ids[0])
    if any(len(row) != sequence_length for row in target_ids):
        raise LanguageModelError("target rows must have equal lengths")
    if any(
        not isinstance(row, (list, tuple)) or len(row) != sequence_length
        for row in loss_mask
    ):
        raise LanguageModelError("loss_mask rows must match target dimensions")
    positions, vocab_size = logits.data.shape
    if positions != batch_size * sequence_length:
        raise LanguageModelError("logit positions do not match target batch dimensions")

    flattened_targets = [token for row in target_ids for token in row]
    flattened_mask = [value for row in loss_mask for value in row]
    for token in flattened_targets:
        _validate_token_id(token, vocab_size)
    if any(
        isinstance(value, bool) or not isinstance(value, int) or value not in (0, 1)
        for value in flattened_mask
    ):
        raise LanguageModelError("loss mask values must be integer 0 or 1")
    valid_count = sum(flattened_mask)
    if valid_count == 0:
        raise LanguageModelError("loss mask must include at least one target position")

    gradient: list[float] = []
    total_loss = 0.0
    for row_index, target in enumerate(flattened_targets):
        start = row_index * vocab_size
        row = logits.data.data[start : start + vocab_size]
        maximum = max(row)
        exponentials = [math.exp(value - maximum) for value in row]
        denominator = sum(exponentials)
        probabilities = [value / denominator for value in exponentials]
        if flattened_mask[row_index]:
            total_loss += math.log(denominator) + maximum - row[target]
            for column, probability in enumerate(probabilities):
                gradient.append(
                    (probability - (1.0 if column == target else 0.0)) / valid_count
                )
        else:
            gradient.extend([0.0] * vocab_size)

    result = TensorValue(Tensor((), (total_loss / valid_count,)), _children=(logits,))

    def backward() -> None:
        scale = result.grad.data[0]
        logits._accumulate(
            Tensor.from_data((value * scale for value in gradient), logits.data.shape)
        )

    result._backward = backward
    return result
