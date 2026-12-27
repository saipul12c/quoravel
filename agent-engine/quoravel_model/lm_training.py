"""Deterministic minibatch training and evaluation for causal language models."""
from __future__ import annotations

import hashlib
import json
import math
import random
from collections.abc import Iterable, Iterator, Sequence
from dataclasses import dataclass

from .dataset import JSONLTokenDataset
from .language_model import make_causal_lm_batch, masked_cross_entropy
from .optim import SGD, clip_grad_norm_
from .transformer import TransformerLanguageModel

_STATE_FORMAT = "quoravel-language-model-training-state"
_STATE_VERSION = 4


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
    validation_dataset_sha256: str | None = None
    validation_losses: tuple[float, ...] = ()
    learning_rate_schedule: str = "constant"
    base_learning_rate: float = 0.0
    min_learning_rate: float = 0.0
    schedule_total_epochs: int | None = None
    shuffle_buffer_size: int = 1024

    def to_dict(self) -> dict[str, object]:
        """Return a JSON-compatible state suitable for checkpoint metadata."""
        return {
            "format": _STATE_FORMAT, "version": _STATE_VERSION,
            "next_epoch": self.next_epoch, "seed": self.seed, "shuffle": self.shuffle,
            "batch_size": self.batch_size, "block_size": self.block_size, "pad_id": self.pad_id,
            "dataset_sha256": self.dataset_sha256, "epoch_losses": list(self.epoch_losses),
            "tokens_seen": self.tokens_seen, "optimizer_steps": self.optimizer_steps,
            "validation_dataset_sha256": self.validation_dataset_sha256,
            "validation_losses": list(self.validation_losses),
            "learning_rate_schedule": self.learning_rate_schedule,
            "base_learning_rate": self.base_learning_rate,
            "min_learning_rate": self.min_learning_rate,
            "schedule_total_epochs": self.schedule_total_epochs,
            "shuffle_buffer_size": self.shuffle_buffer_size,
        }

    @classmethod
    def from_dict(cls, value: object) -> LanguageModelTrainingState:
        """Validate and restore a state read from checkpoint metadata."""
        if not isinstance(value, dict):
            raise LanguageModelTrainingError("training state must be an object")
        common = {
            "format", "version", "next_epoch", "seed", "shuffle", "batch_size",
            "block_size", "pad_id", "dataset_sha256", "epoch_losses", "tokens_seen",
            "optimizer_steps",
        }
        validation = {"validation_dataset_sha256", "validation_losses"}
        schedule = {
            "learning_rate_schedule", "base_learning_rate", "min_learning_rate",
            "schedule_total_epochs",
        }
        streaming = {"shuffle_buffer_size"}
        version = value.get("version")
        valid_fields = (
            (version == 1 and set(value) == common)
            or (version == 2 and set(value) == common | validation)
            or (version == 3 and set(value) == common | validation | schedule)
            or (
                version == _STATE_VERSION
                and set(value) == common | validation | schedule | streaming
            )
        )
        if (
            not valid_fields or isinstance(version, bool) or not isinstance(version, int)
            or value.get("format") != _STATE_FORMAT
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
        validation_digest = value.get("validation_dataset_sha256")
        validation_losses = value.get("validation_losses", [])
        if validation_digest is not None and (
            not isinstance(validation_digest, str) or len(validation_digest) != 64
            or any(character not in "0123456789abcdef" for character in validation_digest)
        ):
            raise LanguageModelTrainingError("training state validation fingerprint is invalid")
        if not isinstance(validation_losses, list) or any(
            isinstance(loss, bool) or not isinstance(loss, (int, float))
            or not math.isfinite(loss) or loss < 0 for loss in validation_losses
        ):
            raise LanguageModelTrainingError("training state validation losses are invalid")
        if (validation_digest is None and validation_losses) or (
            validation_digest is not None and len(validation_losses) != next_epoch
        ):
            raise LanguageModelTrainingError(
                "training state validation history does not match epoch cursor"
            )
        schedule_name = value.get("learning_rate_schedule", "constant")
        base_rate = value.get("base_learning_rate", 0.0)
        minimum_rate = value.get("min_learning_rate", 0.0)
        total_epochs = value.get("schedule_total_epochs")
        if schedule_name not in ("constant", "linear", "cosine"):
            raise LanguageModelTrainingError("training state learning-rate schedule is invalid")
        for name, rate in (("base_learning_rate", base_rate), ("min_learning_rate", minimum_rate)):
            if isinstance(rate, bool) or not isinstance(rate, (int, float)) or (
                not math.isfinite(rate) or rate < 0
            ):
                raise LanguageModelTrainingError(f"training state {name} is invalid")
        buffer_size = value.get("shuffle_buffer_size", 1024)
        if (
            isinstance(buffer_size, bool) or not isinstance(buffer_size, int)
            or buffer_size <= 0
        ):
            raise LanguageModelTrainingError("training state shuffle_buffer_size is invalid")
        if total_epochs is not None and (
            isinstance(total_epochs, bool) or not isinstance(total_epochs, int) or total_epochs <= 0
        ):
            raise LanguageModelTrainingError("training state schedule_total_epochs is invalid")
        if (schedule_name == "constant" and total_epochs is not None) or (
            schedule_name != "constant" and (total_epochs is None or minimum_rate > base_rate)
        ):
            raise LanguageModelTrainingError("training state schedule configuration is invalid")
        return cls(
            next_epoch, integer("seed", minimum=-(2**63)), value["shuffle"],
            integer("batch_size", 1), integer("block_size", 1), integer("pad_id"),
            digest, tuple(float(loss) for loss in losses),
            integer("tokens_seen"), integer("optimizer_steps"), validation_digest,
            tuple(float(loss) for loss in validation_losses), schedule_name,
            float(base_rate), float(minimum_rate), total_epochs, buffer_size,
        )


@dataclass(frozen=True, slots=True)
class LanguageModelTrainingHistory:
    """Cumulative token-weighted metrics and resumable state for a training run."""

    epoch_losses: tuple[float, ...]
    tokens_seen: int
    optimizer_steps: int
    state: LanguageModelTrainingState
    validation_losses: tuple[float, ...] = ()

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


def _prepare_stream_sequence(
    sequence: Sequence[int], *, block_size: int, vocab_size: int,
) -> Iterator[tuple[int, ...]]:
    if not isinstance(sequence, (list, tuple)) or len(sequence) < 2:
        raise LanguageModelTrainingError("each sequence must contain at least two tokens")
    if any(
        isinstance(token, bool) or not isinstance(token, int) or not 0 <= token < vocab_size
        for token in sequence
    ):
        raise LanguageModelTrainingError("sequence contains a token outside the vocabulary")
    for start in range(0, len(sequence) - 1, block_size):
        window = tuple(sequence[start : start + block_size + 1])
        if len(window) >= 2:
            yield window


def _iter_prepared_stream(
    dataset: JSONLTokenDataset, *, block_size: int, vocab_size: int,
) -> Iterator[tuple[int, ...]]:
    for sequence in dataset:
        yield from _prepare_stream_sequence(
            sequence, block_size=block_size, vocab_size=vocab_size,
        )


def _shuffle_stream(
    sequences: Iterable[tuple[int, ...]], *, buffer_size: int, seed: int,
) -> Iterator[tuple[int, ...]]:
    """Deterministic bounded-buffer shuffle; memory is O(buffer_size * block_size)."""
    rng = random.Random(seed)
    buffer: list[tuple[int, ...]] = []
    for sequence in sequences:
        if len(buffer) < buffer_size:
            buffer.append(sequence)
            continue
        selected = rng.randrange(len(buffer))
        yield buffer[selected]
        buffer[selected] = sequence
    while buffer:
        yield buffer.pop(rng.randrange(len(buffer)))


def _run_stream_batches(
    model: TransformerLanguageModel, dataset: JSONLTokenDataset, *,
    optimizer: SGD | None, batch_size: int, block_size: int, pad_id: int,
    shuffle: bool, seed: int, shuffle_buffer_size: int,
    max_grad_norm: float | None = None,
) -> tuple[float, int, int]:
    source = _iter_prepared_stream(
        dataset, block_size=block_size, vocab_size=model.vocab_size,
    )
    if shuffle:
        source = _shuffle_stream(source, buffer_size=shuffle_buffer_size, seed=seed)
    total_loss = 0.0
    tokens_seen = 0
    steps = 0
    batch_sequences: list[tuple[int, ...]] = []

    def run_batch(selected: list[tuple[int, ...]]) -> tuple[float, int]:
        batch = make_causal_lm_batch(
            selected, block_size=block_size, pad_id=pad_id, truncation=True,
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
        return value * valid_tokens, valid_tokens

    for sequence in source:
        batch_sequences.append(sequence)
        if len(batch_sequences) == batch_size:
            batch_loss, batch_tokens = run_batch(batch_sequences)
            total_loss += batch_loss
            tokens_seen += batch_tokens
            steps += int(optimizer is not None)
            batch_sequences = []
    if batch_sequences:
        batch_loss, batch_tokens = run_batch(batch_sequences)
        total_loss += batch_loss
        tokens_seen += batch_tokens
        steps += int(optimizer is not None)
    if tokens_seen == 0:
        raise LanguageModelTrainingError("training batch contains no valid target tokens")
    return total_loss / tokens_seen, tokens_seen, steps


def _scheduled_learning_rate(
    schedule: str, base_rate: float, minimum_rate: float,
    total_epochs: int | None, epoch: int,
) -> float:
    """Return the deterministic learning rate for an absolute epoch index."""
    if schedule == "constant" or total_epochs is None or total_epochs <= 1:
        return base_rate
    progress = min(epoch / (total_epochs - 1), 1.0)
    if schedule == "linear":
        return base_rate + (minimum_rate - base_rate) * progress
    return minimum_rate + (base_rate - minimum_rate) * (
        0.5 * (1.0 + math.cos(math.pi * progress))
    )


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
    model: TransformerLanguageModel,
    sequences: Sequence[Sequence[int]] | JSONLTokenDataset, *,
    batch_size: int = 8, block_size: int, pad_id: int,
) -> float:
    """Return token-weighted next-token cross entropy without updating model parameters."""
    _validate(model, SGD(model.parameters(), 1.0), pad_id, block_size)
    if isinstance(batch_size, bool) or not isinstance(batch_size, int) or batch_size <= 0:
        raise LanguageModelTrainingError("batch_size must be a positive integer")
    if isinstance(sequences, JSONLTokenDataset):
        fingerprint = sequences.fingerprint()
        loss, _, _ = _run_stream_batches(
            model, sequences, optimizer=None, batch_size=batch_size,
            block_size=block_size, pad_id=pad_id, shuffle=False, seed=0,
            shuffle_buffer_size=1,
        )
        if sequences.fingerprint() != fingerprint:
            raise LanguageModelTrainingError("streaming dataset changed during evaluation")
        return loss
    prepared = _prepare_sequences(sequences, block_size=block_size, vocab_size=model.vocab_size)
    loss, _, _ = _run_batches(
        model, prepared, optimizer=None, batch_size=batch_size, block_size=block_size,
        pad_id=pad_id, order=tuple(range(len(prepared))),
    )
    return loss


def train_language_model(
    model: TransformerLanguageModel,
    sequences: Sequence[Sequence[int]] | JSONLTokenDataset, optimizer: SGD, *,
    epochs: int, batch_size: int, block_size: int, pad_id: int,
    shuffle: bool = True, seed: int = 0,
    state: LanguageModelTrainingState | None = None,
    max_grad_norm: float | None = None,
    validation_sequences: Sequence[Sequence[int]] | JSONLTokenDataset | None = None,
    learning_rate_schedule: str = "constant",
    min_learning_rate: float = 0.0,
    schedule_total_epochs: int | None = None,
    shuffle_buffer_size: int = 1024,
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
    streaming = isinstance(sequences, JSONLTokenDataset)
    if isinstance(shuffle_buffer_size, bool) or not isinstance(shuffle_buffer_size, int) or (
        shuffle_buffer_size <= 0
    ):
        raise LanguageModelTrainingError("shuffle_buffer_size must be a positive integer")
    prepared = None if streaming else _prepare_sequences(
        sequences, block_size=block_size, vocab_size=model.vocab_size,
    )
    if streaming and sequences.vocab_size != model.vocab_size:
        raise LanguageModelTrainingError("streaming dataset vocab_size must match the model")
    fingerprint = sequences.fingerprint() if streaming else _dataset_fingerprint(prepared)
    prepared_validation = None
    validation_streaming = isinstance(validation_sequences, JSONLTokenDataset)
    validation_fingerprint = None
    if validation_sequences is not None:
        if validation_streaming:
            if validation_sequences.vocab_size != model.vocab_size:
                raise LanguageModelTrainingError(
                    "validation streaming dataset vocab_size must match the model"
                )
            validation_fingerprint = validation_sequences.fingerprint()
        else:
            prepared_validation = _prepare_sequences(
                validation_sequences, block_size=block_size, vocab_size=model.vocab_size
            )
            validation_fingerprint = _dataset_fingerprint(prepared_validation)
        if validation_fingerprint == fingerprint:
            raise LanguageModelTrainingError(
                "training and validation datasets must not be identical"
            )
    if learning_rate_schedule not in ("constant", "linear", "cosine"):
        raise LanguageModelTrainingError(
            "learning_rate_schedule must be constant, linear, or cosine"
        )
    try:
        minimum_rate = SGD._non_negative_finite(min_learning_rate, "min_learning_rate")
    except ValueError as error:
        raise LanguageModelTrainingError(str(error)) from error
    if schedule_total_epochs is not None and (
        isinstance(schedule_total_epochs, bool) or not isinstance(schedule_total_epochs, int)
        or schedule_total_epochs <= 0
    ):
        raise LanguageModelTrainingError("schedule_total_epochs must be a positive integer")
    if learning_rate_schedule == "constant":
        if schedule_total_epochs is not None or minimum_rate != 0.0:
            raise LanguageModelTrainingError(
                "constant schedule does not accept schedule_total_epochs or min_learning_rate"
            )
    elif schedule_total_epochs is None or minimum_rate > optimizer.learning_rate:
        raise LanguageModelTrainingError(
            "linear and cosine schedules require schedule_total_epochs and min_learning_rate "
            "no greater than the initial learning rate"
        )
    if max_grad_norm is not None:
        try:
            SGD._positive_finite(max_grad_norm, "max_grad_norm")
        except ValueError as error:
            raise LanguageModelTrainingError(str(error)) from error
    if state is None:
        base_rate = optimizer.learning_rate
        current = LanguageModelTrainingState(
            0, seed, shuffle, batch_size, block_size, pad_id, fingerprint,
            validation_dataset_sha256=validation_fingerprint,
            learning_rate_schedule=learning_rate_schedule,
            base_learning_rate=base_rate,
            min_learning_rate=minimum_rate,
            schedule_total_epochs=schedule_total_epochs,
            shuffle_buffer_size=shuffle_buffer_size,
        )
    else:
        if not isinstance(state, LanguageModelTrainingState):
            raise TypeError("state must be a LanguageModelTrainingState")
        state = LanguageModelTrainingState.from_dict(state.to_dict())
        expected = (
            state.seed == seed, state.shuffle == shuffle, state.batch_size == batch_size,
            state.block_size == block_size, state.pad_id == pad_id,
            state.dataset_sha256 == fingerprint,
            state.validation_dataset_sha256 == validation_fingerprint,
            state.learning_rate_schedule == learning_rate_schedule,
            state.min_learning_rate == minimum_rate,
            state.schedule_total_epochs == schedule_total_epochs,
            state.shuffle_buffer_size == shuffle_buffer_size,
        )
        if not all(expected):
            raise LanguageModelTrainingError(
                "resume state does not match dataset or training configuration"
            )
        current = state
        base_rate = (
            optimizer.learning_rate
            if state.learning_rate_schedule == "constant" and state.base_learning_rate == 0.0
            else state.base_learning_rate
        )
        expected_rate = (
            base_rate if state.next_epoch == 0 else _scheduled_learning_rate(
                learning_rate_schedule, base_rate, minimum_rate,
                schedule_total_epochs, state.next_epoch - 1,
            )
        )
        if not math.isclose(optimizer.learning_rate, expected_rate, rel_tol=1e-12):
            raise LanguageModelTrainingError(
                "resume optimizer learning rate does not match training state"
            )
    if learning_rate_schedule != "constant" and current.next_epoch + epochs > schedule_total_epochs:
        raise LanguageModelTrainingError("training would exceed schedule_total_epochs")

    epoch_losses = list(current.epoch_losses)
    tokens_seen = current.tokens_seen
    optimizer_steps = current.optimizer_steps
    validation_losses = list(current.validation_losses)
    for epoch in range(current.next_epoch, current.next_epoch + epochs):
        optimizer.learning_rate = _scheduled_learning_rate(
            learning_rate_schedule, base_rate, minimum_rate, schedule_total_epochs, epoch,
        )
        order: list[int] = []
        if not streaming:
            order = list(range(len(prepared)))
            if shuffle:
                random.Random(seed + epoch).shuffle(order)
        if streaming:
            loss, epoch_tokens, epoch_steps = _run_stream_batches(
                model, sequences, optimizer=optimizer, batch_size=batch_size,
                block_size=block_size, pad_id=pad_id, shuffle=shuffle,
                seed=seed + epoch, shuffle_buffer_size=shuffle_buffer_size,
                max_grad_norm=max_grad_norm,
            )
            if sequences.fingerprint() != fingerprint:
                raise LanguageModelTrainingError(
                    "streaming training dataset changed during an epoch"
                )
        else:
            loss, epoch_tokens, epoch_steps = _run_batches(
                model, prepared, optimizer=optimizer, batch_size=batch_size,
                block_size=block_size, pad_id=pad_id, order=order,
                max_grad_norm=max_grad_norm,
            )
        epoch_losses.append(loss)
        if validation_streaming:
            validation_loss, _, _ = _run_stream_batches(
                model, validation_sequences, optimizer=None, batch_size=batch_size,
                block_size=block_size, pad_id=pad_id, shuffle=False, seed=0,
                shuffle_buffer_size=shuffle_buffer_size,
            )
            if validation_sequences.fingerprint() != validation_fingerprint:
                raise LanguageModelTrainingError(
                    "streaming validation dataset changed during an epoch"
                )
            validation_losses.append(validation_loss)
        elif prepared_validation is not None:
            validation_loss, _, _ = _run_batches(
                model, prepared_validation, optimizer=None, batch_size=batch_size,
                block_size=block_size, pad_id=pad_id,
                order=tuple(range(len(prepared_validation))),
            )
            validation_losses.append(validation_loss)
        tokens_seen += epoch_tokens
        optimizer_steps += epoch_steps

    next_state = LanguageModelTrainingState(
        current.next_epoch + epochs, seed, shuffle, batch_size, block_size, pad_id,
        fingerprint, tuple(epoch_losses), tokens_seen, optimizer_steps,
        validation_fingerprint, tuple(validation_losses), learning_rate_schedule,
        base_rate, minimum_rate, schedule_total_epochs, shuffle_buffer_size,
    )
    return LanguageModelTrainingHistory(
        tuple(epoch_losses), tokens_seen, optimizer_steps, next_state,
        tuple(validation_losses),
    )
