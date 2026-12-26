"""Deterministic in-memory datasets and minibatch iteration for Quoravel."""
from __future__ import annotations

import hashlib
import json
import random
from collections.abc import Iterator, Sequence
from dataclasses import dataclass
from pathlib import Path

from .tensor import Tensor


class DatasetError(ValueError):
    """Raised when dataset or minibatch configuration is invalid."""


@dataclass(frozen=True, slots=True)
class TensorBatch:
    """A pair of input and target tensors containing the same examples."""

    inputs: Tensor
    targets: Tensor


class TensorDataset:
    """A small in-memory supervised dataset backed by rank-two tensors."""

    __slots__ = ("inputs", "targets")

    def __init__(self, inputs: Tensor, targets: Tensor) -> None:
        if not isinstance(inputs, Tensor) or not isinstance(targets, Tensor):
            raise TypeError("dataset inputs and targets must be Tensors")
        if inputs.ndim != 2 or targets.ndim != 2:
            raise DatasetError("dataset inputs and targets must be rank-two tensors")
        if inputs.shape[0] == 0:
            raise DatasetError("dataset must contain at least one example")
        if inputs.shape[0] != targets.shape[0]:
            raise DatasetError("dataset inputs and targets must contain the same number of rows")
        self.inputs = inputs
        self.targets = targets

    def __len__(self) -> int:
        return self.inputs.shape[0]

    def _batch(self, indices: Sequence[int]) -> TensorBatch:
        if not indices:
            raise DatasetError("a batch must contain at least one example")
        input_width = self.inputs.shape[1]
        target_width = self.targets.shape[1]
        input_values: list[float] = []
        target_values: list[float] = []
        for index in indices:
            if isinstance(index, bool) or not isinstance(index, int) or not 0 <= index < len(self):
                raise DatasetError(f"dataset index {index!r} is out of range")
            input_start = index * input_width
            target_start = index * target_width
            input_values.extend(self.inputs.data[input_start : input_start + input_width])
            target_values.extend(self.targets.data[target_start : target_start + target_width])
        return TensorBatch(
            Tensor.from_data(input_values, (len(indices), input_width)),
            Tensor.from_data(target_values, (len(indices), target_width)),
        )

    def batches(
        self,
        batch_size: int,
        *,
        shuffle: bool = False,
        seed: int = 0,
        drop_last: bool = False,
    ) -> BatchIterator:
        """Create a repeatable iterator over this dataset's minibatches."""
        return BatchIterator(self, batch_size, shuffle=shuffle, seed=seed, drop_last=drop_last)


class BatchIterator:
    """Yield row batches, with deterministic optional shuffling."""

    __slots__ = ("dataset", "batch_size", "shuffle", "seed", "drop_last")

    def __init__(
        self,
        dataset: TensorDataset,
        batch_size: int,
        *,
        shuffle: bool = False,
        seed: int = 0,
        drop_last: bool = False,
    ) -> None:
        if not isinstance(dataset, TensorDataset):
            raise TypeError("dataset must be a TensorDataset")
        if isinstance(batch_size, bool) or not isinstance(batch_size, int) or batch_size <= 0:
            raise DatasetError("batch_size must be a positive integer")
        if not isinstance(shuffle, bool) or not isinstance(drop_last, bool):
            raise TypeError("shuffle and drop_last must be booleans")
        if isinstance(seed, bool) or not isinstance(seed, int):
            raise TypeError("seed must be an integer")
        self.dataset = dataset
        self.batch_size = batch_size
        self.shuffle = shuffle
        self.seed = seed
        self.drop_last = drop_last

    def __iter__(self) -> Iterator[TensorBatch]:
        indices = list(range(len(self.dataset)))
        if self.shuffle:
            random.Random(self.seed).shuffle(indices)
        for start in range(0, len(indices), self.batch_size):
            selected = indices[start : start + self.batch_size]
            if self.drop_last and len(selected) < self.batch_size:
                break
            yield self.dataset._batch(selected)



class JSONLTokenDataset:
    """Re-iterable, file-backed token sequences stored as one JSON array per line.

    The loader reads one bounded line at a time and never materializes the
    complete corpus. Keep the source file immutable while training; its
    SHA-256 fingerprint is checked before and after every epoch.
    """

    __slots__ = ("path", "vocab_size", "max_line_bytes", "max_sequence_length")

    def __init__(
        self,
        path: str | Path,
        *,
        vocab_size: int,
        max_line_bytes: int = 1_048_576,
        max_sequence_length: int = 1_000_000,
    ) -> None:
        if isinstance(vocab_size, bool) or not isinstance(vocab_size, int) or vocab_size <= 0:
            raise DatasetError("vocab_size must be a positive integer")
        if (
            isinstance(max_line_bytes, bool) or not isinstance(max_line_bytes, int)
            or max_line_bytes <= 0
        ):
            raise DatasetError("max_line_bytes must be a positive integer")
        if (
            isinstance(max_sequence_length, bool)
            or not isinstance(max_sequence_length, int)
            or max_sequence_length < 2
        ):
            raise DatasetError("max_sequence_length must be an integer of at least two")
        self.path = Path(path)
        self.vocab_size = vocab_size
        self.max_line_bytes = max_line_bytes
        self.max_sequence_length = max_sequence_length
        if not self.path.is_file():
            raise DatasetError(f"token dataset file does not exist: {self.path}")

    def fingerprint(self) -> str:
        """Hash the exact source bytes using bounded-memory reads."""
        digest = hashlib.sha256()
        try:
            with self.path.open("rb") as source:
                while chunk := source.read(1024 * 1024):
                    digest.update(chunk)
        except OSError as error:
            raise DatasetError(f"cannot read token dataset: {error}") from error
        return digest.hexdigest()

    def __iter__(self) -> Iterator[tuple[int, ...]]:
        count = 0
        try:
            with self.path.open("rb") as source:
                line_number = 0
                while True:
                    raw = source.readline(self.max_line_bytes + 1)
                    if not raw:
                        break
                    line_number += 1
                    if len(raw) > self.max_line_bytes and not raw.endswith(b"\n"):
                        raise DatasetError(
                            f"line {line_number} exceeds max_line_bytes "
                            f"({self.max_line_bytes})"
                        )
                    if len(raw) > self.max_line_bytes:
                        raise DatasetError(
                            f"line {line_number} exceeds max_line_bytes "
                            f"({self.max_line_bytes})"
                        )
                    if not raw.strip():
                        continue
                    try:
                        value = json.loads(raw)
                    except (UnicodeDecodeError, json.JSONDecodeError) as error:
                        raise DatasetError(
                            f"line {line_number} is not valid UTF-8 JSON"
                        ) from error
                    if not isinstance(value, list) or len(value) < 2:
                        raise DatasetError(
                            f"line {line_number} must be an array with at least two token IDs"
                        )
                    if len(value) > self.max_sequence_length:
                        raise DatasetError(
                            f"line {line_number} exceeds max_sequence_length "
                            f"({self.max_sequence_length})"
                        )
                    if any(
                        isinstance(token, bool) or not isinstance(token, int)
                        or not 0 <= token < self.vocab_size
                        for token in value
                    ):
                        raise DatasetError(
                            f"line {line_number} contains a token outside the vocabulary"
                        )
                    count += 1
                    yield tuple(value)
        except OSError as error:
            raise DatasetError(f"cannot read token dataset: {error}") from error
        if count == 0:
            raise DatasetError("token dataset must contain at least one non-empty sequence")
