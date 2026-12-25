import math

import pytest

from quoravel_model import Tensor, TensorError


def test_tensor_from_nested_and_shape_metadata() -> None:
    tensor = Tensor.from_nested([[1, 2], [3, 4]])
    assert tensor.shape == (2, 2)
    assert tensor.ndim == 2
    assert tensor.size == 4
    assert tensor.data == (1.0, 2.0, 3.0, 4.0)


def test_tensor_constructors_and_scalar_shape() -> None:
    assert Tensor.zeros((2, 2)).data == (0.0, 0.0, 0.0, 0.0)
    assert Tensor.ones((2,)).data == (1.0, 1.0)
    assert Tensor.full((), 3).data == (3.0,)
    assert Tensor.from_data([7], ()).shape == ()


def test_tensor_rejects_invalid_shapes_and_data() -> None:
    with pytest.raises(TensorError, match="non-negative integers"):
        Tensor.zeros((2, -1))
    with pytest.raises(TensorError, match="non-negative integers"):
        Tensor.zeros((True,))
    with pytest.raises(TensorError, match="does not match shape"):
        Tensor.from_data([1, 2], (3,))
    with pytest.raises(TensorError, match="finite"):
        Tensor.from_data([math.inf], (1,))
    with pytest.raises(TensorError, match="real numbers"):
        Tensor.from_data([True], (1,))


def test_nested_tensor_rejects_ragged_data() -> None:
    with pytest.raises(TensorError, match="rectangular"):
        Tensor.from_nested([[1, 2], [3]])


def test_reshape_preserves_values_and_rejects_size_changes() -> None:
    tensor = Tensor.from_data(range(6), (2, 3))
    assert tensor.reshape((3, 2)).data == tuple(float(value) for value in range(6))
    with pytest.raises(TensorError, match="preserving"):
        tensor.reshape((2, 2))


def test_transpose_matrix() -> None:
    tensor = Tensor.from_nested([[1, 2, 3], [4, 5, 6]])
    assert tensor.transpose().shape == (3, 2)
    assert tensor.transpose().data == (1.0, 4.0, 2.0, 5.0, 3.0, 6.0)


def test_transpose_rejects_non_matrix() -> None:
    with pytest.raises(TensorError, match="rank-two"):
        Tensor.ones((3,)).transpose()


def test_elementwise_addition_and_scalar_operations() -> None:
    left = Tensor.from_nested([[1, 2], [3, 4]])
    right = Tensor.ones((2, 2))
    assert (left + right).data == (2.0, 3.0, 4.0, 5.0)
    assert (left + 2).data == (3.0, 4.0, 5.0, 6.0)
    assert (2 + left).data == (3.0, 4.0, 5.0, 6.0)


def test_elementwise_multiplication_and_shape_validation() -> None:
    tensor = Tensor.from_nested([[1, 2], [3, 4]])
    assert (tensor * 2).data == (2.0, 4.0, 6.0, 8.0)
    assert (tensor * Tensor.full((2, 2), 3)).data == (3.0, 6.0, 9.0, 12.0)
    with pytest.raises(TensorError, match="equal shapes"):
        tensor + Tensor.ones((4,))


def test_matrix_multiplication() -> None:
    left = Tensor.from_nested([[1, 2, 3], [4, 5, 6]])
    right = Tensor.from_nested([[7, 8], [9, 10], [11, 12]])
    assert left.matmul(right).shape == (2, 2)
    assert left.matmul(right).data == (58.0, 64.0, 139.0, 154.0)


def test_matrix_multiplication_handles_empty_inner_dimension() -> None:
    result = Tensor.zeros((2, 0)).matmul(Tensor.zeros((0, 3)))
    assert result.shape == (2, 3)
    assert result.data == (0.0,) * 6


def test_matrix_multiplication_rejects_misaligned_dimensions() -> None:
    with pytest.raises(TensorError, match="do not align"):
        Tensor.ones((2, 3)).matmul(Tensor.ones((2, 2)))


def test_relu() -> None:
    tensor = Tensor.from_nested([[-2, 0, 3]])
    assert tensor.relu().data == (0.0, 0.0, 3.0)


def test_softmax_is_stable_and_normalized_by_row() -> None:
    tensor = Tensor.from_nested([[1000, 1001], [-1000, -1001]])
    result = tensor.softmax()
    assert result.shape == (2, 2)
    assert result.data[0] == pytest.approx(0.2689414214)
    assert result.data[1] == pytest.approx(0.7310585786)
    assert sum(result.data[:2]) == pytest.approx(1.0)
    assert sum(result.data[2:]) == pytest.approx(1.0)


def test_softmax_rejects_unsupported_axis_and_scalar() -> None:
    with pytest.raises(TensorError, match="last axis"):
        Tensor.ones((2, 2)).softmax(axis=0)
    with pytest.raises(TensorError, match="at least one dimension"):
        Tensor.full((), 1).softmax()


def test_tensor_is_immutable() -> None:
    tensor = Tensor.ones((1,))
    with pytest.raises(AttributeError):
        tensor.shape = (2,)
