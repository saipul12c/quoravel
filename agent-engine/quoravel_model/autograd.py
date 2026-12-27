"""Dependency-free scalar reverse-mode automatic differentiation."""
from __future__ import annotations

import math
from collections.abc import Callable
from numbers import Real


class AutogradError(ValueError):
    """Raised when a differentiable scalar operation is invalid."""


def _finite(value: Real, label: str = "value") -> float:
    if isinstance(value, bool) or not isinstance(value, Real):
        raise AutogradError(f"{label} must be a real number")
    result = float(value)
    if not math.isfinite(result):
        raise AutogradError(f"{label} must be finite")
    return result


class Value:
    """A scalar value in a reverse-mode computation graph.

    Values retain their parents and a local backward function. Calling
    :meth:`backward` traverses the reachable graph once in topological order
    and accumulates gradients. This is a correctness-first CPU reference,
    not a vectorized tensor autograd implementation.
    """

    __slots__ = ("_data", "grad", "_prev", "_backward", "_op")

    def __init__(self, data: Real, *, _children: tuple[Value, ...] = (), _op: str = "") -> None:
        self._data = _finite(data)
        self.grad = 0.0
        self._prev = _children
        self._backward: Callable[[], None] = lambda: None
        self._op = _op

    @property
    def data(self) -> float:
        return self._data

    @staticmethod
    def _coerce(other: Value | Real) -> Value:
        return other if isinstance(other, Value) else Value(other)

    @staticmethod
    def _accumulate(target: Value, amount: float) -> None:
        result = target.grad + amount
        if not math.isfinite(result):
            raise AutogradError("backward produced a non-finite gradient")
        target.grad = result

    def __add__(self, other: Value | Real) -> Value:
        right = self._coerce(other)
        result = Value(self.data + right.data, _children=(self, right), _op="add")

        def backward() -> None:
            self._accumulate(self, result.grad)
            self._accumulate(right, result.grad)

        result._backward = backward
        return result

    def __radd__(self, other: Value | Real) -> Value:
        return self + other

    def __neg__(self) -> Value:
        result = Value(-self.data, _children=(self,), _op="neg")

        def backward() -> None:
            self._accumulate(self, -result.grad)

        result._backward = backward
        return result

    def __sub__(self, other: Value | Real) -> Value:
        return self + -self._coerce(other)

    def __rsub__(self, other: Value | Real) -> Value:
        return self._coerce(other) - self

    def __mul__(self, other: Value | Real) -> Value:
        right = self._coerce(other)
        result = Value(self.data * right.data, _children=(self, right), _op="mul")

        def backward() -> None:
            self._accumulate(self, right.data * result.grad)
            self._accumulate(right, self.data * result.grad)

        result._backward = backward
        return result

    def __rmul__(self, other: Value | Real) -> Value:
        return self * other

    def __truediv__(self, other: Value | Real) -> Value:
        right = self._coerce(other)
        if right.data == 0:
            raise AutogradError("division by zero")
        result = Value(self.data / right.data, _children=(self, right), _op="div")

        def backward() -> None:
            self._accumulate(self, result.grad / right.data)
            self._accumulate(right, -self.data * result.grad / (right.data ** 2))

        result._backward = backward
        return result

    def __rtruediv__(self, other: Value | Real) -> Value:
        return self._coerce(other) / self

    def __pow__(self, exponent: Real) -> Value:
        power = _finite(exponent, "exponent")
        try:
            output = self.data**power
            derivative = power * (self.data ** (power - 1)) if power != 0 else 0.0
        except (OverflowError, ValueError, ZeroDivisionError) as error:
            raise AutogradError("power operation is undefined for these values") from error
        result = Value(output, _children=(self,), _op="pow")

        def backward() -> None:
            self._accumulate(self, derivative * result.grad)

        result._backward = backward
        return result

    def relu(self) -> Value:
        result = Value(max(0.0, self.data), _children=(self,), _op="relu")

        def backward() -> None:
            self._accumulate(self, (1.0 if self.data > 0 else 0.0) * result.grad)

        result._backward = backward
        return result

    def backward(self, gradient: Real = 1.0) -> None:
        """Backpropagate from this value, resetting gradients in its graph."""
        seed = _finite(gradient, "initial gradient")
        topological: list[Value] = []
        visited: set[Value] = set()

        def visit(node: Value) -> None:
            if node in visited:
                return
            visited.add(node)
            for parent in node._prev:
                visit(parent)
            topological.append(node)

        visit(self)
        for node in topological:
            node.grad = 0.0
        self.grad = seed
        for node in reversed(topological):
            node._backward()

    def __repr__(self) -> str:
        return f"Value(data={self.data}, grad={self.grad})"
