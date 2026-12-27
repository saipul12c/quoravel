import pytest

from quoravel_model import LayerError, Linear, ReLU, Sequential, Tensor, TensorValue


def test_sequential_composes_linear_relu_and_backpropagates() -> None:
    model = Sequential(Linear(2, 3, seed=1), ReLU(), Linear(3, 1, seed=2))
    inputs = TensorValue(Tensor.from_nested([[1.0, 2.0], [3.0, 4.0]]))
    output = model(inputs)
    assert output.data.shape == (2, 1)
    output.sum().backward()
    assert len(model.parameters()) == 4
    assert all(parameter.grad.size == parameter.data.size for parameter in model.parameters())


def test_sequential_accepts_layer_sequence_and_validates_dimensions() -> None:
    model = Sequential([Linear(2, 4), ReLU(), Linear(4, 1)])
    assert len(model.parameters()) == 4
    with pytest.raises(LayerError, match="dimensions"):
        Sequential(Linear(2, 4), Linear(3, 1))


def test_sequential_rejects_unknown_layers() -> None:
    with pytest.raises(TypeError, match="Linear and ReLU"):
        Sequential(Linear(2, 2), object())  # type: ignore[arg-type]
