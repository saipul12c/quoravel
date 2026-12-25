import math

import pytest

from quoravel_model import AutogradError, Value


def test_addition_and_gradient_accumulation() -> None:
    x = Value(2)
    y = Value(3)
    result = x + y + x
    result.backward()
    assert result.data == 7
    assert x.grad == 2
    assert y.grad == 1


def test_multiplication_chain_rule() -> None:
    x = Value(3)
    y = Value(4)
    result = x * y
    result.backward()
    assert x.grad == 4
    assert y.grad == 3


def test_mixed_expression_matches_analytic_gradient() -> None:
    x = Value(2)
    y = Value(-3)
    result = (x * y + x**2) / 2
    result.backward()
    assert result.data == -1
    assert x.grad == pytest.approx(0.5)
    assert y.grad == pytest.approx(1.0)


def test_relu_gradient_at_positive_and_non_positive_values() -> None:
    positive = Value(2)
    negative = Value(-2)
    zero = Value(0)
    (positive.relu() + negative.relu() + zero.relu()).backward()
    assert positive.grad == 1
    assert negative.grad == 0
    assert zero.grad == 0


def test_shared_subgraph_accumulates_all_paths() -> None:
    x = Value(3)
    shared = x * x
    result = shared + shared * 2
    result.backward()
    assert x.grad == 18


def test_backward_resets_gradients_for_repeated_calls() -> None:
    x = Value(3)
    result = x * x
    result.backward()
    assert x.grad == 6
    result.backward()
    assert x.grad == 6


def test_backward_accepts_seed_gradient() -> None:
    x = Value(4)
    (x * 3).backward(gradient=2)
    assert x.grad == 6


def test_scalar_arithmetic_and_reverse_operators() -> None:
    x = Value(6)
    result = 10 - x + 2 * x - x / 2 + 8 / x
    result.backward()
    assert result.data == pytest.approx(13.3333333333)
    assert x.grad == pytest.approx(1.5 - 8 / 36)


def test_division_by_zero_is_rejected() -> None:
    with pytest.raises(AutogradError, match="division by zero"):
        Value(1) / 0


@pytest.mark.parametrize("bad", [True, math.inf, -math.inf, math.nan, "1"])
def test_invalid_scalar_values_are_rejected(bad: object) -> None:
    with pytest.raises(AutogradError):
        Value(bad)  # type: ignore[arg-type]


def test_invalid_seed_gradient_is_rejected() -> None:
    with pytest.raises(AutogradError, match="initial gradient"):
        Value(1).backward(math.inf)


def test_power_rejects_undefined_fractional_negative_base() -> None:
    with pytest.raises(AutogradError):
        (Value(-2) ** 0.5).backward()


def test_power_and_negation_gradients() -> None:
    x = Value(3)
    result = -(x**3)
    result.backward()
    assert x.grad == -27
