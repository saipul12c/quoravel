"""Reverse-mode automatic differentiation for reference CPU tensors."""
from __future__ import annotations

from collections.abc import Callable

from .tensor import Tensor, TensorError


class TensorAutogradError(ValueError):
    """Raised when a differentiable tensor operation is invalid."""


def _add(left: Tensor, right: Tensor) -> Tensor:
    if left.shape != right.shape:
        raise TensorAutogradError("gradient shapes must match")
    return Tensor.from_data((a + b for a, b in zip(left.data, right.data, strict=True)), left.shape)


def _zeros_like(value: Tensor) -> Tensor:
    return Tensor.zeros(value.shape)


class TensorValue:
    """A tensor and its reverse-mode computation graph.

    Supported operations are same-shape addition/multiplication, rank-two
    matrix multiplication, ReLU, and sum reduction. backward computes a
    vector-Jacobian product; without a seed it differentiates the sum of
    output elements by using an all-ones gradient.
    """

    __slots__ = ("data", "grad", "_prev", "_backward")

    def __init__(self, data: Tensor, *, _children: tuple[TensorValue, ...] = ()) -> None:
        if not isinstance(data, Tensor):
            raise TypeError("TensorValue data must be a Tensor")
        self.data = data
        self.grad = _zeros_like(data)
        self._prev = _children
        self._backward: Callable[[], None] = lambda: None

    def _accumulate(self, gradient: Tensor) -> None:
        if gradient.shape != self.data.shape:
            raise TensorAutogradError("gradient shape does not match its tensor")
        try:
            self.grad = _add(self.grad, gradient)
        except TensorError as error:
            raise TensorAutogradError("gradient accumulation failed") from error

    def __add__(self, other: TensorValue) -> TensorValue:
        if not isinstance(other, TensorValue):
            return NotImplemented
        if self.data.shape != other.data.shape:
            raise TensorAutogradError("elementwise operands must have equal shapes")
        result = TensorValue(self.data + other.data, _children=(self, other))

        def backward() -> None:
            self._accumulate(result.grad)
            other._accumulate(result.grad)

        result._backward = backward
        return result

    def __radd__(self, other: TensorValue) -> TensorValue:
        return self + other

    def __sub__(self, other: TensorValue) -> TensorValue:
        if not isinstance(other, TensorValue):
            return NotImplemented
        if self.data.shape != other.data.shape:
            raise TensorAutogradError("elementwise operands must have equal shapes")
        result = TensorValue(self.data + other.data * -1.0, _children=(self, other))

        def backward() -> None:
            self._accumulate(result.grad)
            other._accumulate(result.grad * -1.0)

        result._backward = backward
        return result

    def __rsub__(self, other: TensorValue) -> TensorValue:
        if not isinstance(other, TensorValue):
            return NotImplemented
        return other - self

    def __mul__(self, other: TensorValue) -> TensorValue:
        if not isinstance(other, TensorValue):
            return NotImplemented
        if self.data.shape != other.data.shape:
            raise TensorAutogradError("elementwise operands must have equal shapes")
        result = TensorValue(self.data * other.data, _children=(self, other))

        def backward() -> None:
            left_gradient = Tensor.from_data(
                (g * value for g, value in zip(result.grad.data, other.data.data, strict=True)),
                self.data.shape,
            )
            right_gradient = Tensor.from_data(
                (g * value for g, value in zip(result.grad.data, self.data.data, strict=True)),
                other.data.shape,
            )
            self._accumulate(left_gradient)
            other._accumulate(right_gradient)

        result._backward = backward
        return result

    def __rmul__(self, other: TensorValue) -> TensorValue:
        return self * other

    def matmul(self, other: TensorValue) -> TensorValue:
        if not isinstance(other, TensorValue):
            raise TypeError("matmul operand must be a TensorValue")
        result = TensorValue(self.data.matmul(other.data), _children=(self, other))

        def backward() -> None:
            rows, inner = self.data.shape
            _, columns = other.data.shape
            left_gradient = [0.0] * self.data.size
            right_gradient = [0.0] * other.data.size
            for row in range(rows):
                for column in range(columns):
                    upstream = result.grad.data[row * columns + column]
                    for index in range(inner):
                        left_index = row * inner + index
                        right_index = index * columns + column
                        left_gradient[left_index] += upstream * other.data.data[right_index]
                        right_gradient[right_index] += self.data.data[left_index] * upstream
            self._accumulate(Tensor.from_data(left_gradient, self.data.shape))
            other._accumulate(Tensor.from_data(right_gradient, other.data.shape))

        result._backward = backward
        return result

    def relu(self) -> TensorValue:
        result = TensorValue(self.data.relu(), _children=(self,))

        def backward() -> None:
            gradient = Tensor.from_data(
                (upstream if value > 0.0 else 0.0
                 for value, upstream in zip(self.data.data, result.grad.data, strict=True)),
                self.data.shape,
            )
            self._accumulate(gradient)

        result._backward = backward
        return result

    def sum(self) -> TensorValue:
        result = TensorValue(Tensor((), (sum(self.data.data),)), _children=(self,))

        def backward() -> None:
            self._accumulate(Tensor.full(self.data.shape, result.grad.data[0]))

        result._backward = backward
        return result

    def mean(self) -> TensorValue:
        """Reduce all elements to their arithmetic mean."""
        if self.data.size == 0:
            raise TensorAutogradError("mean requires a tensor with at least one value")
        result = TensorValue(
            Tensor((), (sum(self.data.data) / self.data.size,)),
            _children=(self,),
        )

        def backward() -> None:
            gradient = result.grad.data[0] / self.data.size
            self._accumulate(Tensor.full(self.data.shape, gradient))

        result._backward = backward
        return result

    def backward(self, gradient: Tensor | None = None) -> None:
        """Backpropagate and reset gradients in the reachable graph."""
        if gradient is None:
            seed = Tensor.ones(self.data.shape)
        elif isinstance(gradient, Tensor):
            seed = gradient
        else:
            raise TypeError("backward gradient must be a Tensor")
        if seed.shape != self.data.shape:
            raise TensorAutogradError("initial gradient shape must match output shape")

        topological: list[TensorValue] = []
        visited: set[TensorValue] = set()

        def visit(node: TensorValue) -> None:
            if node in visited:
                return
            visited.add(node)
            for parent in node._prev:
                visit(parent)
            topological.append(node)

        visit(self)
        for node in topological:
            node.grad = _zeros_like(node.data)
        self.grad = seed
        for node in reversed(topological):
            node._backward()

    def __repr__(self) -> str:
        return f"TensorValue(data={self.data!r}, grad={self.grad!r})"
