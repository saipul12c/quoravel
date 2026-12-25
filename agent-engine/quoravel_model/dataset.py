"""Deterministic in-memory datasets and minibatch iteration for Quoravel."""
from __future__ import annotations

import random
from collections.abc import Iterator, Sequence
from dataclasses import dataclass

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
