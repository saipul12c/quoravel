import pytest

from quoravel_model import Tensor, TensorAutogradError, TensorValue


def test_tensor_value_addition_and_shared_gradient_accumulation() -> None:
    x = TensorValue(Tensor.from_data([1, 2], (2,)))
    y = TensorValue(Tensor.from_data([3, 4], (2,)))
    (x + y + x).sum().backward()
    assert x.grad.data == (2.0, 2.0)
    assert y.grad.data == (1.0, 1.0)


def test_tensor_value_elementwise_multiplication_gradient() -> None:
    x = TensorValue(Tensor.from_data([2, 3], (2,)))
    y = TensorValue(Tensor.from_data([4, 5], (2,)))
    (x * y).sum().backward()
    assert x.grad.data == (4.0, 5.0)
    assert y.grad.data == (2.0, 3.0)


def test_tensor_value_matmul_gradients() -> None:
    left = TensorValue(Tensor.from_nested([[1, 2], [3, 4]]))
    right = TensorValue(Tensor.from_nested([[5, 6], [7, 8]]))
    left.matmul(right).sum().backward()
    assert left.grad.data == (11.0, 15.0, 11.0, 15.0)
    assert right.grad.data == (4.0, 4.0, 6.0, 6.0)


def test_tensor_value_relu_gradient() -> None:
    value = TensorValue(Tensor.from_nested([[-2, 0, 3]]))
    value.relu().sum().backward()
    assert value.grad.data == (0.0, 0.0, 1.0)


def test_tensor_value_backward_seed_and_shape_validation() -> None:
    value = TensorValue(Tensor.from_data([2, 4], (2,)))
    (value * value).backward(Tensor.from_data([3, 5], (2,)))
    assert value.grad.data == (12.0, 40.0)
    with pytest.raises(TensorAutogradError, match="initial gradient shape"):
        value.backward(Tensor.ones((1,)))


def test_tensor_value_repeated_backward_resets_gradients() -> None:
    value = TensorValue(Tensor.from_data([2, 3], (2,)))
    result = (value * value).sum()
    result.backward()
    assert value.grad.data == (4.0, 6.0)
    result.backward()
    assert value.grad.data == (4.0, 6.0)


def test_tensor_value_matmul_matches_finite_difference() -> None:
    epsilon = 1e-6
    left_data = [1.2, -0.7]
    right_data = [0.4, 2.1]
    left = TensorValue(Tensor.from_data(left_data, (1, 2)))
    right = TensorValue(Tensor.from_data(right_data, (2, 1)))
    left.matmul(right).sum().backward()

    def objective(values: list[float]) -> float:
        return Tensor.from_data(values, (1, 2)).matmul(
            Tensor.from_data(right_data, (2, 1))
        ).data[0]

    numeric = (objective([left_data[0] + epsilon, left_data[1]])
               - objective([left_data[0] - epsilon, left_data[1]])) / (2 * epsilon)
    assert left.grad.data[0] == pytest.approx(numeric, rel=1e-6)


def test_tensor_value_rejects_shape_mismatch() -> None:
    left = TensorValue(Tensor.ones((2,)))
    right = TensorValue(Tensor.ones((1,)))
    with pytest.raises(TensorAutogradError, match="equal shapes"):
        _ = left + right
