"""Small reproducible supervised training and evaluation utilities."""
from __future__ import annotations

import math
from collections.abc import Callable
from dataclasses import dataclass

from .dataset import DatasetError, TensorDataset
from .optim import SGD
from .tensor import Tensor
from .tensor_autograd import TensorValue


class TrainingError(ValueError):
    """Raised when a model or training configuration is invalid."""


@dataclass(frozen=True, slots=True)
class TrainingHistory:
    """Aggregate metrics and work performed by a training run."""

    epoch_losses: tuple[float, ...]
    examples_seen: int
    optimizer_steps: int

    @property
    def final_loss(self) -> float:
        return self.epoch_losses[-1]


def mean_squared_error(predictions: TensorValue, targets: Tensor) -> TensorValue:
    """Return scalar mean-squared error while retaining prediction gradients."""
    if not isinstance(predictions, TensorValue):
        raise TypeError("predictions must be a TensorValue")
    if not isinstance(targets, Tensor):
        raise TypeError("targets must be a Tensor")
    if predictions.data.shape != targets.shape:
        raise TrainingError(
            f"prediction shape {predictions.data.shape} does not match target shape {targets.shape}"
        )
    difference = predictions - TensorValue(targets)
    return (difference * difference).mean()


def _validate_model(model: Callable[[TensorValue], TensorValue]) -> None:
    if not callable(model):
        raise TypeError("model must be callable")


def _validate_batch_size(batch_size: int) -> None:
    if isinstance(batch_size, bool) or not isinstance(batch_size, int) or batch_size <= 0:
        raise TrainingError("batch_size must be a positive integer")


def evaluate(
    model: Callable[[TensorValue], TensorValue],
    dataset: TensorDataset,
    *,
    batch_size: int = 256,
) -> float:
    """Compute example-weighted mean-squared error without updating parameters."""
    _validate_model(model)
    if not isinstance(dataset, TensorDataset):
        raise TypeError("dataset must be a TensorDataset")
    _validate_batch_size(batch_size)
    total_loss = 0.0
    examples = 0
    for batch in dataset.batches(batch_size):
        predictions = model(TensorValue(batch.inputs))
        if not isinstance(predictions, TensorValue):
            raise TrainingError("model must return a TensorValue")
        loss = mean_squared_error(predictions, batch.targets).data.data[0]
        count = batch.inputs.shape[0]
        total_loss += loss * count
        examples += count
    if examples == 0:
        raise DatasetError("cannot evaluate an empty dataset")
    result = total_loss / examples
    if not math.isfinite(result):
        raise TrainingError("evaluation produced a non-finite loss")
    return result


def train(
    model: Callable[[TensorValue], TensorValue],
    dataset: TensorDataset,
    optimizer: SGD,
    *,
    epochs: int,
    batch_size: int,
    shuffle: bool = True,
    seed: int = 0,
) -> TrainingHistory:
    """Train a callable model using minibatch MSE and an explicit SGD optimizer.

    The same seed and configuration produce the same minibatch order. The model
    must return a TensorValue and expose its parameters to the supplied optimizer.
    """
    _validate_model(model)
    if not isinstance(dataset, TensorDataset):
        raise TypeError("dataset must be a TensorDataset")
    if not isinstance(optimizer, SGD):
        raise TypeError("optimizer must be an SGD instance")
    if isinstance(epochs, bool) or not isinstance(epochs, int) or epochs <= 0:
        raise TrainingError("epochs must be a positive integer")
    _validate_batch_size(batch_size)
    if not isinstance(shuffle, bool):
        raise TypeError("shuffle must be a boolean")
    if isinstance(seed, bool) or not isinstance(seed, int):
        raise TypeError("seed must be an integer")

    epoch_losses: list[float] = []
    examples_seen = 0
    optimizer_steps = 0
    for epoch in range(epochs):
        weighted_loss = 0.0
        epoch_examples = 0
        for batch in dataset.batches(batch_size, shuffle=shuffle, seed=seed + epoch):
            optimizer.zero_grad()
            predictions = model(TensorValue(batch.inputs))
            if not isinstance(predictions, TensorValue):
                raise TrainingError("model must return a TensorValue")
            loss = mean_squared_error(predictions, batch.targets)
            loss_value = loss.data.data[0]
            if not math.isfinite(loss_value):
                raise TrainingError("training produced a non-finite loss")
            loss.backward()
            optimizer.step()
            count = batch.inputs.shape[0]
            weighted_loss += loss_value * count
            epoch_examples += count
            examples_seen += count
            optimizer_steps += 1
        if epoch_examples == 0:
            raise DatasetError("training dataset produced no batches")
        epoch_losses.append(weighted_loss / epoch_examples)

    return TrainingHistory(tuple(epoch_losses), examples_seen, optimizer_steps)
