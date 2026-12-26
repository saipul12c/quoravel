import pytest

from quoravel_model import (
    AttentionError,
    LayerNorm,
    MultiHeadSelfAttention,
    Tensor,
    TensorValue,
    TransformerDecoderBlock,
    TransformerError,
    TransformerLanguageModel,
)


def test_multi_head_attention_forward_shape_and_backward() -> None:
    layer = MultiHeadSelfAttention(4, 2, seed=7)
    inputs = TensorValue(Tensor.from_nested([
        [1.0, 0.0, 0.0, 1.0],
        [0.0, 1.0, 1.0, 0.0],
        [1.0, 1.0, 0.0, 0.0],
    ]))
    output = layer(inputs, batch_size=1, sequence_length=3)
    assert output.data.shape == (3, 4)
    output.sum().backward()
    assert any(value != 0 for value in inputs.grad.data)
    assert all(any(value != 0 for value in parameter.grad.data) for parameter in layer.parameters())


def test_attention_rejects_invalid_dimensions_and_masks() -> None:
    with pytest.raises(AttentionError, match="divisible"):
        MultiHeadSelfAttention(5, 2)
    layer = MultiHeadSelfAttention(4, 2)
    inputs = TensorValue(Tensor.ones((2, 4)))
    with pytest.raises(AttentionError, match="attention_mask"):
        layer(inputs, batch_size=1, sequence_length=2, attention_mask=[[1]])


def test_attention_mask_prevents_padded_key_influence() -> None:
    layer = MultiHeadSelfAttention(2, 1, seed=3)
    inputs = TensorValue(Tensor.from_nested([[1.0, 0.0], [0.0, 1.0]]))
    output = layer(
        inputs, batch_size=1, sequence_length=2, attention_mask=[[1, 0]]
    )
    output.sum().backward()
    assert inputs.grad.data[2:] == pytest.approx((0.0, 0.0))


def test_layer_norm_forward_backward_and_parameter_gradients() -> None:
    layer = LayerNorm(3)
    inputs = TensorValue(Tensor.from_nested([[1.0, 2.0, 3.0], [2.0, 4.0, 6.0]]))
    output = layer(inputs)
    assert output.data.shape == (2, 3)
    output.sum().backward()
    assert all(value == pytest.approx(0.0, abs=1e-8) for value in inputs.grad.data)
    assert any(value != 0 for value in layer.bias.grad.data)


def test_decoder_block_and_language_model_forward_backward() -> None:
    block = TransformerDecoderBlock(4, 2, 8, seed=4)
    inputs = TensorValue(Tensor.from_nested([
        [0.1, 0.2, 0.3, 0.4],
        [0.4, 0.3, 0.2, 0.1],
    ]))
    output = block(inputs, batch_size=1, sequence_length=2)
    output.sum().backward()
    assert output.data.shape == (2, 4)
    model = TransformerLanguageModel(
        vocab_size=12, model_dim=4, num_heads=2, num_layers=1,
        feed_forward_dim=8, max_length=8, padding_idx=0, seed=11,
    )
    logits = model([[1, 2, 3], [4, 5, 0]], attention_mask=[[1, 1, 1], [1, 1, 0]])
    assert logits.data.shape == (6, 12)
    assert len(model.parameters()) == len({id(parameter) for parameter in model.parameters()})
    (logits * TensorValue(Tensor.ones(logits.data.shape))).sum().backward()
    assert all(parameter.grad.shape == parameter.data.shape for parameter in model.parameters())


def test_language_model_rejects_context_and_input_shape_errors() -> None:
    model = TransformerLanguageModel(10, 4, 2, 1, 8, 2)
    with pytest.raises(TransformerError, match="max_length"):
        model([[1, 2, 3]])
    with pytest.raises(TransformerError, match="equal lengths"):
        model([[1, 2], [3]])


def test_attention_all_padding_sequence_produces_zero_attention_output() -> None:
    layer = MultiHeadSelfAttention(2, 1, seed=5)
    inputs = TensorValue(Tensor.from_nested([[1.0, 0.0], [0.0, 1.0]]))
    output = layer(
        inputs,
        batch_size=1,
        sequence_length=2,
        attention_mask=[[0, 0]],
    )
    assert output.data.data == pytest.approx((0.0, 0.0, 0.0, 0.0))
    output.sum().backward()
    assert all(value == pytest.approx(0.0) for value in inputs.grad.data)
