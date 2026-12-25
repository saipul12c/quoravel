import pytest

from quoravel_model import Tensor
from quoravel_model.optim import OptimizerError, Parameter, SGD


def test_sgd_updates_parameter_and_clears_gradient() -> None:
    weight = Parameter(Tensor.from_data([2.0, -1.0], (2,)))
    weight.grad = Tensor.from_data([0.5, -2.0], (2,))
    optimizer = SGD([weight], learning_rate=0.1)

    optimizer.step()

    assert weight.data.data == pytest.approx((1.95, -0.8))
    assert weight.grad.data == (0.0, 0.0)


def test_sgd_supports_coupled_weight_decay() -> None:
    weight = Parameter(Tensor.from_data([2.0], (1,)))
    weight.grad = Tensor.from_data([0.5], (1,))
    SGD([weight], learning_rate=0.1, weight_decay=0.2).step()
    assert weight.data.data == pytest.approx((1.91,))


def test_sgd_zero_grad_clears_all_parameters() -> None:
    first = Parameter(Tensor.ones((2,)))
    second = Parameter(Tensor.ones((1,)))
    first.grad = Tensor.full((2,), 3.0)
    second.grad = Tensor.full((1,), 4.0)

    SGD([first, second], learning_rate=0.01).zero_grad()

    assert first.grad.data == (0.0, 0.0)
    assert second.grad.data == (0.0,)


@pytest.mark.parametrize("learning_rate", [0, -1, float("inf"), float("nan"), True])
def test_sgd_rejects_invalid_learning_rate(learning_rate: float) -> None:
    with pytest.raises(OptimizerError, match="learning_rate"):
        SGD([Parameter(Tensor.ones((1,)))], learning_rate=learning_rate)


@pytest.mark.parametrize("weight_decay", [-1, float("inf"), float("nan"), True])
def test_sgd_rejects_invalid_weight_decay(weight_decay: float) -> None:
    with pytest.raises(OptimizerError, match="weight_decay"):
        SGD([Parameter(Tensor.ones((1,)))], learning_rate=0.1, weight_decay=weight_decay)


def test_sgd_rejects_empty_duplicate_and_non_parameter_collections() -> None:
    parameter = Parameter(Tensor.ones((1,)))
    with pytest.raises(OptimizerError, match="at least one"):
        SGD([], learning_rate=0.1)
    with pytest.raises(OptimizerError, match="duplicates"):
        SGD([parameter, parameter], learning_rate=0.1)
    with pytest.raises(TypeError, match="Parameter"):
        SGD([parameter, object()], learning_rate=0.1)  # type: ignore[list-item]


def test_sgd_rejects_non_leaf_parameter_without_partial_update() -> None:
    first = Parameter(Tensor.from_data([2.0], (1,)))
    second = Parameter(Tensor.from_data([3.0], (1,)))
    first.grad = Tensor.ones((1,))
    second._prev = (first,)
    optimizer = SGD([first, second], learning_rate=0.1)

    with pytest.raises(OptimizerError, match="leaf"):
        optimizer.step()

    assert first.data.data == (2.0,)
    assert second.data.data == (3.0,)


def test_sgd_step_starts_a_fresh_leaf_graph() -> None:
    weight = Parameter(Tensor.from_data([2.0], (1,)))
    loss = (weight * weight).sum()
    loss.backward()
    optimizer = SGD([weight], learning_rate=0.1)
    optimizer.step()

    assert weight.data.data == pytest.approx((1.6,))
    next_loss = (weight * weight).sum()
    next_loss.backward()
    assert weight.grad.data == pytest.approx((3.2,))
