"""Small, dependency-free CPU tensor reference engine for Quoravel.

This implementation prioritizes explicit shapes and numerical correctness over
performance. It is a reference backend, not an optimized training or inference
runtime; native/accelerated kernels can implement the same API in later stages.
"""
from __future__ import annotations

import math
from collections.abc import Iterable, Sequence
from dataclasses import dataclass
from numbers import Real


class TensorError(ValueError):
    """Raised when tensor shapes or numerical inputs are invalid."""


def _normalize_shape(shape: Sequence[int]) -> tuple[int, ...]:
    if not isinstance(shape, (list, tuple)):
        raise TensorError("shape must be a list or tuple of dimensions")
    normalized = tuple(shape)
    if any(
        isinstance(dimension, bool)
        or not isinstance(dimension, int)
        or dimension < 0
        for dimension in normalized
    ):
        raise TensorError("tensor dimensions must be non-negative integers")
    return normalized


def _numeric_value(value: Real) -> float:
    if isinstance(value, bool) or not isinstance(value, Real):
        raise TensorError("tensor values must be real numbers")
    result = float(value)
    if not math.isfinite(result):
        raise TensorError("tensor values must be finite")
    return result


@dataclass(frozen=True, slots=True)
class Tensor:
    """Immutable row-major tensor backed by a flat tuple of Python floats."""

    shape: tuple[int, ...]
    data: tuple[float, ...]

    def __post_init__(self) -> None:
        shape = _normalize_shape(self.shape)
        if not isinstance(self.data, tuple):
            raise TensorError("tensor data must be an immutable tuple")
        expected = math.prod(shape)
        if len(self.data) != expected:
            raise TensorError(
                f"data length {len(self.data)} does not match shape {shape} ({expected} values)"
            )
        values = tuple(_numeric_value(value) for value in self.data)
        object.__setattr__(self, "shape", shape)
        object.__setattr__(self, "data", values)

    @classmethod
    def from_data(cls, data: Iterable[Real], shape: Sequence[int]) -> Tensor:
        """Build a tensor from flat row-major values and an explicit shape."""
        if isinstance(data, (str, bytes)):
            raise TensorError("tensor data must be an iterable of numbers")
        return cls(_normalize_shape(shape), tuple(data))

    @classmethod
    def from_nested(cls, values: object) -> Tensor:
        """Build a tensor from a rectangular nested list/tuple."""

        def flatten(value: object) -> tuple[tuple[int, ...], list[Real]]:
            if isinstance(value, (list, tuple)):
                if not value:
                    return (0,), []
                children = [flatten(item) for item in value]
                child_shape = children[0][0]
                if any(shape != child_shape for shape, _ in children[1:]):
                    raise TensorError("nested tensor data must be rectangular")
                flattened = [number for _, child in children for number in child]
                return (len(value), *child_shape), flattened
            if isinstance(value, bool) or not isinstance(value, Real):
                raise TensorError("nested tensor values must be real numbers")
            return (), [value]

        shape, data = flatten(values)
        return cls.from_data(data, shape)

    @classmethod
    def zeros(cls, shape: Sequence[int]) -> Tensor:
        normalized = _normalize_shape(shape)
        return cls(normalized, (0.0,) * math.prod(normalized))

    @classmethod
    def ones(cls, shape: Sequence[int]) -> Tensor:
        normalized = _normalize_shape(shape)
        return cls(normalized, (1.0,) * math.prod(normalized))

    @classmethod
    def full(cls, shape: Sequence[int], value: Real) -> Tensor:
        normalized = _normalize_shape(shape)
        number = _numeric_value(value)
        return cls(normalized, (number,) * math.prod(normalized))

    @property
    def ndim(self) -> int:
        return len(self.shape)

    @property
    def size(self) -> int:
        return len(self.data)

    def reshape(self, shape: Sequence[int]) -> Tensor:
        normalized = _normalize_shape(shape)
        if math.prod(normalized) != self.size:
            raise TensorError("cannot reshape tensor without preserving its number of values")
        return Tensor(normalized, self.data)

    def transpose(self) -> Tensor:
        """Transpose a rank-two matrix."""
        if self.ndim != 2:
            raise TensorError("transpose currently requires a rank-two tensor")
        rows, columns = self.shape
        values = tuple(
            self.data[row * columns + column]
            for column in range(columns)
            for row in range(rows)
        )
        return Tensor((columns, rows), values)

    def _binary(self, other: Tensor | Real, operation: str) -> Tensor:
        if isinstance(other, Tensor):
            if self.shape != other.shape:
                raise TensorError(
                    f"elementwise operands must have equal shapes: {self.shape} != {other.shape}"
                )
            right = other.data
        else:
            scalar = _numeric_value(other)
            right = (scalar,) * self.size

        if operation == "add":
            values = tuple(left + value for left, value in zip(self.data, right, strict=True))
        else:
            values = tuple(left * value for left, value in zip(self.data, right, strict=True))
        return Tensor(self.shape, values)

    def __add__(self, other: Tensor | Real) -> Tensor:
        return self._binary(other, "add")

    def __radd__(self, other: Tensor | Real) -> Tensor:
        return self + other

    def __mul__(self, other: Tensor | Real) -> Tensor:
        return self._binary(other, "multiply")

    def __rmul__(self, other: Tensor | Real) -> Tensor:
        return self * other

    def matmul(self, other: Tensor) -> Tensor:
        """Multiply two rank-two matrices using a straightforward CPU kernel."""
        if not isinstance(other, Tensor):
            raise TypeError("matmul operand must be a Tensor")
        if self.ndim != 2 or other.ndim != 2:
            raise TensorError("matmul currently requires two rank-two tensors")
        rows, inner = self.shape
        other_inner, columns = other.shape
        if inner != other_inner:
            raise TensorError(
                f"matmul dimensions do not align: {self.shape} and {other.shape}"
            )

        # i-k-j ordering walks the right-hand matrix contiguously and reuses
        # each left-hand scalar across a full output row.
        output = [0.0] * (rows * columns)
        left = self.data
        right = other.data
        for row in range(rows):
            left_offset = row * inner
            output_offset = row * columns
            for index in range(inner):
                left_value = left[left_offset + index]
                right_offset = index * columns
                for column in range(columns):
                    output[output_offset + column] += left_value * right[right_offset + column]
        if any(not math.isfinite(value) for value in output):
            raise TensorError("matmul produced a non-finite value")
        return Tensor((rows, columns), tuple(output))

    def relu(self) -> Tensor:
        """Apply the rectified linear unit elementwise."""
        return Tensor(self.shape, tuple(max(0.0, value) for value in self.data))

    def softmax(self, axis: int = -1) -> Tensor:
        """Apply numerically stable softmax along the final dimension."""
        if self.ndim == 0:
            raise TensorError("softmax requires at least one dimension")
        if isinstance(axis, bool) or not isinstance(axis, int):
            raise TensorError("softmax axis must be an integer")
        if axis not in (-1, self.ndim - 1):
            raise TensorError("the reference softmax currently supports only the last axis")
        width = self.shape[-1]
        if width == 0:
            return Tensor(self.shape, ())
        rows = self.size // width
        output: list[float] = []
        for row in range(rows):
            start = row * width
            values = self.data[start : start + width]
            maximum = max(values)
            exponentials = [math.exp(value - maximum) for value in values]
            denominator = sum(exponentials)
            output.extend(value / denominator for value in exponentials)
        return Tensor(self.shape, tuple(output))
