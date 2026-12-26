"""Small dependency-free optimizers for Quoravel tensor parameters."""
from __future__ import annotations

import math
from collections.abc import Iterable

from .tensor import Tensor, TensorError
from .tensor_autograd import TensorValue


class OptimizerError(ValueError):
    """Raised when optimizer configuration or parameters are invalid."""


class Parameter(TensorValue):
    """A trainable leaf tensor whose value can be updated by an optimizer."""

    def __init__(self, data: Tensor) -> None:
        super().__init__(data)

    def zero_grad(self) -> None:
        """Clear the accumulated gradient without changing the parameter value."""
        self.grad = Tensor.zeros(self.data.shape)


def clip_grad_norm_(parameters: Iterable[Parameter], max_norm: float) -> float:
    """Clip gradients by global L2 norm and return the norm before clipping."""
    values = tuple(parameters)
    if not values or any(not isinstance(item, Parameter) for item in values):
        raise OptimizerError("parameters must be a non-empty collection of Parameter values")
    if len({id(item) for item in values}) != len(values):
        raise OptimizerError("parameters must not contain duplicates")
    limit = SGD._positive_finite(max_norm, "max_norm")
    flattened = []
    for parameter in values:
        if parameter.grad.shape != parameter.data.shape:
            raise OptimizerError("parameter gradient shape does not match its value")
        if any(not math.isfinite(value) for value in parameter.grad.data):
            raise OptimizerError("gradient contains a non-finite value")
        flattened.extend(parameter.grad.data)
    norm = math.hypot(*flattened)
    if not math.isfinite(norm):
        raise OptimizerError("global gradient norm is not finite")
    if norm > limit:
        scale = limit / norm
        clipped = [
            Tensor.from_data((value * scale for value in item.grad.data), item.grad.shape)
            for item in values
        ]
        for parameter, gradient in zip(values, clipped, strict=True):
            parameter.grad = gradient
    return norm

class SGD:
    """Plain stochastic gradient descent over an explicit parameter collection.

    Weight decay, when non-zero, is coupled L2 regularization. Updates are
    calculated and validated for every parameter before any value is changed.
    """

    def __init__(
        self,
        parameters: Iterable[Parameter],
        learning_rate: float,
        *,
        weight_decay: float = 0.0,
    ) -> None:
        self.parameters = tuple(parameters)
        if not self.parameters:
            raise OptimizerError("SGD requires at least one parameter")
        if any(not isinstance(parameter, Parameter) for parameter in self.parameters):
            raise TypeError("SGD parameters must all be Parameter instances")
        if len({id(parameter) for parameter in self.parameters}) != len(self.parameters):
            raise OptimizerError("SGD parameters must not contain duplicates")
        self.learning_rate = self._positive_finite(learning_rate, "learning_rate")
        self.weight_decay = self._non_negative_finite(weight_decay, "weight_decay")

    @staticmethod
    def _positive_finite(value: float, name: str) -> float:
        if isinstance(value, bool) or not isinstance(value, (int, float)):
            raise OptimizerError(f"{name} must be a finite positive number")
        result = float(value)
        if not math.isfinite(result) or result <= 0.0:
            raise OptimizerError(f"{name} must be a finite positive number")
        return result

    @staticmethod
    def _non_negative_finite(value: float, name: str) -> float:
        if isinstance(value, bool) or not isinstance(value, (int, float)):
            raise OptimizerError(f"{name} must be a finite non-negative number")
        result = float(value)
        if not math.isfinite(result) or result < 0.0:
            raise OptimizerError(f"{name} must be a finite non-negative number")
        return result

    def zero_grad(self) -> None:
        """Clear gradients for all parameters managed by this optimizer."""
        for parameter in self.parameters:
            parameter.zero_grad()

    def step(self) -> None:
        """Apply one SGD update; leave every parameter untouched on validation error."""
        updates: list[Tensor] = []
        for parameter in self.parameters:
            if parameter._prev:
                raise OptimizerError("optimizer parameters must remain leaf tensors")
            if parameter.grad.shape != parameter.data.shape:
                raise OptimizerError("parameter gradient shape does not match its value")
            values = []
            for value, gradient in zip(parameter.data.data, parameter.grad.data, strict=True):
                adjusted_gradient = gradient + self.weight_decay * value
                updated = value - self.learning_rate * adjusted_gradient
                if not math.isfinite(updated):
                    raise OptimizerError("SGD update produced a non-finite parameter value")
                values.append(updated)
            try:
                updates.append(Tensor.from_data(values, parameter.data.shape))
            except TensorError as error:
                raise OptimizerError("SGD could not construct a valid parameter update") from error

        # Commit only after all candidate values have passed validation.
        for parameter, updated in zip(self.parameters, updates, strict=True):
            parameter.data = updated
            parameter.zero_grad()
            parameter._prev = ()
            parameter._backward = lambda: None
