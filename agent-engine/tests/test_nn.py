import pytest

from quoravel_model import (
    LayerError,
    Linear,
    Parameter,
    ReLU,
    SGD,
    Tensor,
    TensorValue,
)


def test_linear_forward_and_backward_gradients() -> None:
    layer = Linear(
        2,
        2,
        weight=Tensor.from_nested([[0.1, 0.2], [0.3, 0.4]]),
        bias_value=Tensor.from_data([0.5, -0.5], (2,)),
    )
    inputs = TensorValue(Tensor.from_nested([[1, 2], [3, 4]]))

    output = layer(inputs)
    assert output.data.data == pytest.approx((1.2, 0.5, 2.0, 1.7))
    output.sum().backward()

    assert inputs.grad.data == pytest.approx((0.3, 0.7, 0.3, 0.7))
    assert layer.weight.grad.data == pytest.approx((4.0, 4.0, 6.0, 6.0))
    assert layer.bias is not None
    assert layer.bias.grad.data == pytest.approx((2.0, 2.0))


def test_linear_without_bias_and_parameters() -> None:
    layer = Linear(
        2,
        1,
        bias=False,
        weight=Tensor.from_nested([[2], [3]]),
    )
    assert layer.bias is None
    assert layer.parameters() == (layer.weight,)
    output = layer(TensorValue(Tensor.from_nested([[4, 5]])))
    assert output.data.data == (23.0,)


def test_linear_parameters_work_with_sgd() -> None:
    layer = Linear(
        1,
        1,
        weight=Tensor.from_nested([[0.0]]),
        bias_value=Tensor.from_data([0.0], (1,)),
    )
    optimizer = SGD(layer.parameters(), learning_rate=0.1)
    prediction = layer(TensorValue(Tensor.from_nested([[2.0]])))
    (prediction * prediction).sum().backward()
    optimizer.step()
    assert layer.weight.data.data == pytest.approx((0.0,))
    assert layer.bias is not None
    assert layer.bias.data.data == pytest.approx((0.0,))


def test_linear_rejects_invalid_dimensions_and_input_shapes() -> None:
    with pytest.raises(LayerError, match="in_features"):
        Linear(0, 2)
    layer = Linear(2, 1)
    with pytest.raises(LayerError, match="rank-two"):
        layer(TensorValue(Tensor.ones((2,))))
    with pytest.raises(LayerError, match="expected 2"):
        layer(TensorValue(Tensor.ones((1, 3))))


def test_linear_initialization_is_reproducible() -> None:
    first = Linear(3, 2, seed=42)
    second = Linear(3, 2, seed=42)
    assert first.weight.data == second.weight.data
    assert first.weight.data.shape == (3, 2)


def test_relu_layer_backpropagates() -> None:
    inputs = TensorValue(Tensor.from_nested([[-1.0, 0.0, 2.0]]))
    output = ReLU()(inputs)
    assert output.data.data == (0.0, 0.0, 2.0)
    output.sum().backward()
    assert inputs.grad.data == (0.0, 0.0, 1.0)


def test_relu_rejects_non_tensor_value() -> None:
    with pytest.raises(TypeError, match="TensorValue"):
        ReLU()(Tensor.ones((1,)))  # type: ignore[arg-type]


def test_linear_rejects_invalid_bias_configuration() -> None:
    with pytest.raises(LayerError, match="bias_value"):
        Linear(2, 1, bias=False, bias_value=Tensor.zeros((1,)))
    with pytest.raises(LayerError, match="bias must have shape"):
        Linear(2, 1, bias_value=Tensor.zeros((2,)))
