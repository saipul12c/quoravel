"""Deterministic minibatch training and evaluation for causal language models."""
from __future__ import annotations

import math
import random
from collections.abc import Sequence
from dataclasses import dataclass

from .language_model import make_causal_lm_batch, masked_cross_entropy
from .optim import SGD
from .transformer import TransformerLanguageModel


class LanguageModelTrainingError(ValueError):
    """Raised when causal language-model training data or configuration is invalid."""


@dataclass(frozen=True, slots=True)
class LanguageModelTrainingHistory:
    """Token-weighted epoch metrics and work performed by a language-model run."""

    epoch_losses: tuple[float, ...]
    tokens_seen: int
    optimizer_steps: int

    @property
    def final_loss(self) -> float:
        return self.epoch_losses[-1]


def _prepare_sequences(
    sequences: Sequence[Sequence[int]],
    *,
    block_size: int,
    vocab_size: int,
) -> tuple[tuple[int, ...], ...]:
    if not isinstance(sequences, (list, tuple)) or not sequences:
        raise LanguageModelTrainingError("sequences must be a non-empty list or tuple")
    if isinstance(block_size, bool) or not isinstance(block_size, int) or block_size <= 0:
        raise LanguageModelTrainingError("block_size must be a positive integer")
    prepared: list[tuple[int, ...]] = []
    for sequence in sequences:
        if not isinstance(sequence, (list, tuple)) or len(sequence) < 2:
            raise LanguageModelTrainingError("each sequence must contain at least two tokens")
        if any(
            isinstance(token, bool) or not isinstance(token, int) or not 0 <= token < vocab_size
            for token in sequence
        ):
            raise LanguageModelTrainingError("sequence contains a token outside the vocabulary")
        # Adjacent windows share their boundary token so no next-token target is lost.
        for start in range(0, len(sequence) - 1, block_size):
            window = tuple(sequence[start : start + block_size + 1])
            if len(window) >= 2:
                prepared.append(window)
    if not prepared:
        raise LanguageModelTrainingError("sequences do not contain any next-token targets")
    return tuple(prepared)


def _validate(
    model: TransformerLanguageModel,
    optimizer: SGD,
    pad_id: int,
    block_size: int,
) -> None:
    if not isinstance(model, TransformerLanguageModel):
        raise TypeError("model must be a TransformerLanguageModel")
    if not isinstance(optimizer, SGD):
        raise TypeError("optimizer must be an SGD instance")
    if tuple(optimizer.parameters) != model.parameters():
        raise LanguageModelTrainingError("optimizer parameters must match model parameters")
    if (
        isinstance(pad_id, bool) or not isinstance(pad_id, int)
        or not 0 <= pad_id < model.vocab_size
    ):
        raise LanguageModelTrainingError("pad_id must be a valid vocabulary token ID")
    if model.padding_idx is not None and model.padding_idx != pad_id:
        raise LanguageModelTrainingError("pad_id must match the model padding_idx")
    if (
        isinstance(block_size, bool) or not isinstance(block_size, int)
        or block_size <= 0 or block_size > model.max_length
    ):
        raise LanguageModelTrainingError("block_size must be between 1 and model max_length")


def _run_batches(
    model: TransformerLanguageModel,
    sequences: tuple[tuple[int, ...], ...],
    *,
    optimizer: SGD | None,
    batch_size: int,
    block_size: int,
    pad_id: int,
    order: Sequence[int],
) -> tuple[float, int, int]:
    total_loss = 0.0
    tokens_seen = 0
    steps = 0
    for offset in range(0, len(order), batch_size):
        selected = [sequences[index] for index in order[offset : offset + batch_size]]
        batch = make_causal_lm_batch(
            selected, block_size=block_size, pad_id=pad_id, truncation=True
        )
        valid_tokens = sum(sum(row) for row in batch.loss_mask)
        if optimizer is not None:
            optimizer.zero_grad()
        logits = model(batch.input_ids, attention_mask=batch.loss_mask)
        loss = masked_cross_entropy(logits, batch.target_ids, batch.loss_mask)
        value = loss.data.data[0]
        if not math.isfinite(value):
            raise LanguageModelTrainingError("language-model loss is not finite")
        if optimizer is not None:
            loss.backward()
            optimizer.step()
            steps += 1
        total_loss += value * valid_tokens
        tokens_seen += valid_tokens
    if tokens_seen == 0:
        raise LanguageModelTrainingError("training batch contains no valid target tokens")
    return total_loss / tokens_seen, tokens_seen, steps


def evaluate_language_model(
    model: TransformerLanguageModel,
    sequences: Sequence[Sequence[int]],
    *,
    batch_size: int = 8,
    block_size: int,
    pad_id: int,
) -> float:
    """Return token-weighted next-token cross entropy without updating parameters."""
    _validate(model, SGD(model.parameters(), 1.0), pad_id, block_size)
    if isinstance(batch_size, bool) or not isinstance(batch_size, int) or batch_size <= 0:
        raise LanguageModelTrainingError("batch_size must be a positive integer")
    prepared = _prepare_sequences(
        sequences, block_size=block_size, vocab_size=model.vocab_size
    )
    loss, _, _ = _run_batches(
        model, prepared, optimizer=None, batch_size=batch_size,
        block_size=block_size, pad_id=pad_id, order=tuple(range(len(prepared))),
    )
    return loss


def train_language_model(
    model: TransformerLanguageModel,
    sequences: Sequence[Sequence[int]],
    optimizer: SGD,
    *,
    epochs: int,
    batch_size: int,
    block_size: int,
    pad_id: int,
    shuffle: bool = True,
    seed: int = 0,
) -> LanguageModelTrainingHistory:
    """Train a decoder-only model on token sequences using masked next-token loss.

    Long sequences are split into adjacent context windows. The final token of
    each window becomes the first context token of the next window, preserving
    every next-token target without crossing document boundaries.
    """
    _validate(model, optimizer, pad_id, block_size)
    if isinstance(epochs, bool) or not isinstance(epochs, int) or epochs <= 0:
        raise LanguageModelTrainingError("epochs must be a positive integer")
    if isinstance(batch_size, bool) or not isinstance(batch_size, int) or batch_size <= 0:
        raise LanguageModelTrainingError("batch_size must be a positive integer")
    if not isinstance(shuffle, bool):
        raise TypeError("shuffle must be a boolean")
    if isinstance(seed, bool) or not isinstance(seed, int):
        raise TypeError("seed must be an integer")
    prepared = _prepare_sequences(
        sequences, block_size=block_size, vocab_size=model.vocab_size
    )
    epoch_losses: list[float] = []
    tokens_seen = 0
    optimizer_steps = 0
    for epoch in range(epochs):
        order = list(range(len(prepared)))
        if shuffle:
            random.Random(seed + epoch).shuffle(order)
        loss, epoch_tokens, epoch_steps = _run_batches(
            model, prepared, optimizer=optimizer, batch_size=batch_size,
            block_size=block_size, pad_id=pad_id, order=order,
        )
        epoch_losses.append(loss)
        tokens_seen += epoch_tokens
        optimizer_steps += epoch_steps
    return LanguageModelTrainingHistory(tuple(epoch_losses), tokens_seen, optimizer_steps)
