"""Small trainable neural-network layers built on Quoravel tensor autograd."""
from __future__ import annotations

import math
import random

from .optim import Parameter
from .tensor import Tensor, TensorError
from .tensor_autograd import TensorAutogradError, TensorValue


class LayerError(ValueError):
    """Raised when a layer configuration or input is invalid."""


class Linear:
    """A fully connected layer for rank-two (batch, features) inputs.

    Weights use a seeded Xavier-uniform initialization by default. Biases are
    initialized to zero. The reference implementation intentionally supports
    explicit two-dimensional batches and does not perform implicit broadcasting.
    """

    def __init__(
        self,
        in_features: int,
        out_features: int,
        *,
        bias: bool = True,
        seed: int = 0,
        weight: Tensor | None = None,
        bias_value: Tensor | None = None,
    ) -> None:
        for name, value in (("in_features", in_features), ("out_features", out_features)):
            if isinstance(value, bool) or not isinstance(value, int) or value <= 0:
                raise LayerError(f"{name} must be a positive integer")
        if not isinstance(bias, bool):
            raise TypeError("bias must be a boolean")
        if isinstance(seed, bool) or not isinstance(seed, int):
            raise TypeError("seed must be an integer")
        if weight is not None and not isinstance(weight, Tensor):
            raise TypeError("weight must be a Tensor")
        if bias_value is not None and not isinstance(bias_value, Tensor):
            raise TypeError("bias_value must be a Tensor")

        if weight is None:
            bound = math.sqrt(6.0 / (in_features + out_features))
            generator = random.Random(seed)
            weight = Tensor.from_data(
                (
                    generator.uniform(-bound, bound)
                    for _ in range(in_features * out_features)
                ),
                (in_features, out_features),
            )
        if weight.shape != (in_features, out_features):
            raise LayerError(
                f"weight must have shape {(in_features, out_features)}, got {weight.shape}"
            )
        if bias:
            if bias_value is None:
                bias_value = Tensor.zeros((out_features,))
            if bias_value.shape != (out_features,):
                raise LayerError(
                    f"bias must have shape {(out_features,)}, got {bias_value.shape}"
                )
            self.bias: Parameter | None = Parameter(bias_value)
        elif bias_value is not None:
            raise LayerError("bias_value cannot be supplied when bias is disabled")
        else:
            self.bias = None

        self.in_features = in_features
        self.out_features = out_features
        self.weight = Parameter(weight)

    def __call__(self, inputs: TensorValue) -> TensorValue:
        """Apply the layer to a (batch, in_features) TensorValue."""
        if not isinstance(inputs, TensorValue):
            raise TypeError("Linear input must be a TensorValue")
        if inputs.data.ndim != 2:
            raise LayerError("Linear input must be a rank-two (batch, features) tensor")
        if inputs.data.shape[1] != self.in_features:
            raise LayerError(
                f"Linear expected {self.in_features} input features, "
                f"got {inputs.data.shape[1]}"
            )

        projected = inputs.matmul(self.weight)
        if self.bias is None:
            return projected

        rows = projected.data.shape[0]
        columns = self.out_features
        bias_data = self.bias.data.data
        output_data = Tensor.from_data(
            (
                value + bias_data[column]
                for row in range(rows)
                for column, value in enumerate(
                    projected.data.data[row * columns : (row + 1) * columns]
                )
            ),
            (rows, columns),
        )
        result = TensorValue(output_data, _children=(projected, self.bias))

        def backward() -> None:
            projected._accumulate(result.grad)
            bias_gradient = [
                sum(
                    result.grad.data[row * columns + column]
                    for row in range(rows)
                )
                for column in range(columns)
            ]
            self.bias._accumulate(Tensor.from_data(bias_gradient, (columns,)))

        result._backward = backward
        return result

    def parameters(self) -> tuple[Parameter, ...]:
        """Return trainable parameters in stable weight-then-bias order."""
        if self.bias is None:
            return (self.weight,)
        return (self.weight, self.bias)


class ReLU:
    """Elementwise rectified-linear activation for TensorValue inputs."""

    def __call__(self, inputs: TensorValue) -> TensorValue:
        if not isinstance(inputs, TensorValue):
            raise TypeError("ReLU input must be a TensorValue")
        return inputs.relu()
