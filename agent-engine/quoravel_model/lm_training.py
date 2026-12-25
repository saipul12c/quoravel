"""Deterministic minibatch training and evaluation for causal language models."""
from __future__ import annotations

import hashlib
import json
import math
import random
from collections.abc import Sequence
from dataclasses import dataclass

from .language_model import make_causal_lm_batch, masked_cross_entropy
from .optim import SGD, clip_grad_norm_
from .transformer import TransformerLanguageModel

_STATE_FORMAT = "quoravel-language-model-training-state"
_STATE_VERSION = 1


class LanguageModelTrainingError(ValueError):
    """Raised when causal language-model training data or configuration is invalid."""


@dataclass(frozen=True, slots=True)
class LanguageModelTrainingState:
    """Serializable deterministic cursor for exactly resuming an SGD training run."""

    next_epoch: int
    seed: int
    shuffle: bool
    batch_size: int
    block_size: int
    pad_id: int
    dataset_sha256: str
    epoch_losses: tuple[float, ...] = ()
    tokens_seen: int = 0
    optimizer_steps: int = 0

    def to_dict(self) -> dict[str, object]:
        """Return a JSON-compatible state suitable for checkpoint metadata."""
        return {
            "format": _STATE_FORMAT, "version": _STATE_VERSION,
            "next_epoch": self.next_epoch, "seed": self.seed, "shuffle": self.shuffle,
            "batch_size": self.batch_size, "block_size": self.block_size, "pad_id": self.pad_id,
            "dataset_sha256": self.dataset_sha256, "epoch_losses": list(self.epoch_losses),
            "tokens_seen": self.tokens_seen, "optimizer_steps": self.optimizer_steps,
        }

    @classmethod
    def from_dict(cls, value: object) -> LanguageModelTrainingState:
        """Validate and restore a state read from checkpoint metadata."""
        if not isinstance(value, dict):
            raise LanguageModelTrainingError("training state must be an object")
        expected = {
            "format", "version", "next_epoch", "seed", "shuffle", "batch_size",
            "block_size", "pad_id", "dataset_sha256", "epoch_losses",
            "tokens_seen", "optimizer_steps",
        }
        if set(value) != expected:
            raise LanguageModelTrainingError("training state fields are invalid")
        if (
            value["format"] != _STATE_FORMAT
            or isinstance(value["version"], bool)
            or not isinstance(value["version"], int)
            or value["version"] != _STATE_VERSION
        ):
            raise LanguageModelTrainingError("unsupported training state format or version")

        def integer(name: str, minimum: int = 0) -> int:
            item = value[name]
            if isinstance(item, bool) or not isinstance(item, int) or item < minimum:
                raise LanguageModelTrainingError(f"training state {name} is invalid")
            return item

        if not isinstance(value["shuffle"], bool):
            raise LanguageModelTrainingError("training state shuffle is invalid")
        digest = value["dataset_sha256"]
        if not isinstance(digest, str) or len(digest) != 64 or any(
            character not in "0123456789abcdef" for character in digest
        ):
            raise LanguageModelTrainingError("training state dataset fingerprint is invalid")
        losses = value["epoch_losses"]
        if not isinstance(losses, list) or any(
            isinstance(loss, bool) or not isinstance(loss, (int, float))
            or not math.isfinite(loss) or loss < 0 for loss in losses
        ):
            raise LanguageModelTrainingError("training state epoch losses are invalid")
        next_epoch = integer("next_epoch")
        if next_epoch != len(losses):
            raise LanguageModelTrainingError("training state epoch cursor does not match history")
        return cls(
            next_epoch, integer("seed", minimum=-(2**63)), value["shuffle"],
            integer("batch_size", 1), integer("block_size", 1), integer("pad_id"),
            digest, tuple(float(loss) for loss in losses),
            integer("tokens_seen"), integer("optimizer_steps"),
        )


@dataclass(frozen=True, slots=True)
class LanguageModelTrainingHistory:
    """Cumulative token-weighted metrics and resumable state for a training run."""

    epoch_losses: tuple[float, ...]
    tokens_seen: int
    optimizer_steps: int
    state: LanguageModelTrainingState

    @property
    def final_loss(self) -> float:
        return self.epoch_losses[-1]


def _prepare_sequences(
    sequences: Sequence[Sequence[int]], *, block_size: int, vocab_size: int,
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


def _dataset_fingerprint(sequences: tuple[tuple[int, ...], ...]) -> str:
    return hashlib.sha256(json.dumps(sequences, separators=(",", ":")).encode("ascii")).hexdigest()


def _validate(
    model: TransformerLanguageModel,
    optimizer: SGD,
    pad_id: int,
    block_size: int,
) -> None:
    if not isinstance(model, TransformerLanguageModel):
        raise TypeError(
            "model must be a TransformerLanguageModel"
        )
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
    model: TransformerLanguageModel, sequences: tuple[tuple[int, ...], ...], *,
    optimizer: SGD | None, batch_size: int, block_size: int, pad_id: int,
    order: Sequence[int], max_grad_norm: float | None = None,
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
            if max_grad_norm is not None:
                clip_grad_norm_(optimizer.parameters, max_grad_norm)
            optimizer.step()
            steps += 1
        total_loss += value * valid_tokens
        tokens_seen += valid_tokens
    if tokens_seen == 0:
        raise LanguageModelTrainingError("training batch contains no valid target tokens")
    return total_loss / tokens_seen, tokens_seen, steps


def evaluate_language_model(
    model: TransformerLanguageModel, sequences: Sequence[Sequence[int]], *,
    batch_size: int = 8, block_size: int, pad_id: int,
) -> float:
    """Return token-weighted next-token cross entropy without updating model parameters."""
    _validate(model, SGD(model.parameters(), 1.0), pad_id, block_size)
    if isinstance(batch_size, bool) or not isinstance(batch_size, int) or batch_size <= 0:
        raise LanguageModelTrainingError("batch_size must be a positive integer")
    prepared = _prepare_sequences(sequences, block_size=block_size, vocab_size=model.vocab_size)
    loss, _, _ = _run_batches(
        model, prepared, optimizer=None, batch_size=batch_size, block_size=block_size,
        pad_id=pad_id, order=tuple(range(len(prepared))),
    )
    return loss


def train_language_model(
    model: TransformerLanguageModel, sequences: Sequence[Sequence[int]], optimizer: SGD, *,
    epochs: int, batch_size: int, block_size: int, pad_id: int,
    shuffle: bool = True, seed: int = 0,
    state: LanguageModelTrainingState | None = None,
    max_grad_norm: float | None = None,
) -> LanguageModelTrainingHistory:
    """Train a decoder-only model, optionally resuming a deterministic prior run.

    Adjacent context windows preserve every next-token target. Resume state is
    bound to the prepared token dataset and all training configuration. Restore
    model weights and SGD configuration separately through a model checkpoint.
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
    prepared = _prepare_sequences(sequences, block_size=block_size, vocab_size=model.vocab_size)
    fingerprint = _dataset_fingerprint(prepared)
    if max_grad_norm is not None:
        try:
            SGD._positive_finite(max_grad_norm, "max_grad_norm")
        except ValueError as error:
            raise LanguageModelTrainingError(str(error)) from error
    if state is None:
        current = LanguageModelTrainingState(
            0, seed, shuffle, batch_size, block_size, pad_id, fingerprint
        )
    else:
        if not isinstance(state, LanguageModelTrainingState):
            raise TypeError("state must be a LanguageModelTrainingState")
        state = LanguageModelTrainingState.from_dict(state.to_dict())
        expected = (
            state.seed == seed, state.shuffle == shuffle, state.batch_size == batch_size,
            state.block_size == block_size, state.pad_id == pad_id,
            state.dataset_sha256 == fingerprint,
        )
        if not all(expected):
            raise LanguageModelTrainingError(
                "resume state does not match dataset or training configuration"
            )
        current = state

    epoch_losses = list(current.epoch_losses)
    tokens_seen = current.tokens_seen
    optimizer_steps = current.optimizer_steps
    for epoch in range(current.next_epoch, current.next_epoch + epochs):
        order = list(range(len(prepared)))
        if shuffle:
            random.Random(seed + epoch).shuffle(order)
        loss, epoch_tokens, epoch_steps = _run_batches(
            model, prepared, optimizer=optimizer, batch_size=batch_size,
            block_size=block_size, pad_id=pad_id, order=order,
            max_grad_norm=max_grad_norm,
        )
        epoch_losses.append(loss)
        tokens_seen += epoch_tokens
        optimizer_steps += epoch_steps

    next_state = LanguageModelTrainingState(
        current.next_epoch + epochs, seed, shuffle, batch_size, block_size, pad_id,
        fingerprint, tuple(epoch_losses), tokens_seen, optimizer_steps,
    )
    return LanguageModelTrainingHistory(
        tuple(epoch_losses), tokens_seen, optimizer_steps, next_state
    )
