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


def test_layer_norm_input_gradient_matches_finite_difference() -> None:
    layer = LayerNorm(3)
    layer.weight.data = Tensor.from_data([0.7, 1.2, -0.4], (3,))
    layer.bias.data = Tensor.from_data([0.1, -0.2, 0.3], (3,))
    values = [0.2, -0.7, 1.3]
    upstream = [0.3, -0.5, 0.8]
    inputs = TensorValue(Tensor.from_data(values, (1, 3)))
    output = layer(inputs)
    objective = (output * TensorValue(Tensor.from_data(upstream, (1, 3)))).sum()
    objective.backward()

    def evaluate(candidate: list[float]) -> float:
        result = layer(TensorValue(Tensor.from_data(candidate, (1, 3))))
        return sum(
            value * weight
            for value, weight in zip(result.data.data, upstream, strict=True)
        )

    epsilon = 1e-6
    numeric = []
    for index in range(len(values)):
        plus = values.copy()
        minus = values.copy()
        plus[index] += epsilon
        minus[index] -= epsilon
        numeric.append((evaluate(plus) - evaluate(minus)) / (2 * epsilon))
    assert inputs.grad.data == pytest.approx(numeric, rel=1e-5, abs=1e-7)


def test_attention_input_gradient_matches_finite_difference() -> None:
    layer = MultiHeadSelfAttention(2, 1, seed=23)
    values = [0.2, -0.4, 0.7, 0.1]
    upstream = [0.3, -0.6, 0.8, 0.2]
    inputs = TensorValue(Tensor.from_data(values, (2, 2)))
    output = layer(inputs, batch_size=1, sequence_length=2)
    objective = (output * TensorValue(Tensor.from_data(upstream, (2, 2)))).sum()
    objective.backward()

    def evaluate(candidate: list[float]) -> float:
        result = layer(
            TensorValue(Tensor.from_data(candidate, (2, 2))),
            batch_size=1,
            sequence_length=2,
        )
        return sum(
            value * weight
            for value, weight in zip(result.data.data, upstream, strict=True)
        )

    epsilon = 1e-6
    numeric = []
    for index in range(len(values)):
        plus = values.copy()
        minus = values.copy()
        plus[index] += epsilon
        minus[index] -= epsilon
        numeric.append((evaluate(plus) - evaluate(minus)) / (2 * epsilon))
    assert inputs.grad.data == pytest.approx(numeric, rel=1e-5, abs=1e-7)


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



def test_fused_qkv_projection_matches_independent_linears_and_gradients() -> None:
    from quoravel_model.attention import _fused_qkv_projection
    from quoravel_model.nn import Linear

    inputs_data = [[0.2, -0.4, 0.7], [1.0, 0.3, -0.2]]
    fused_layers = (
        Linear(3, 3, seed=31),
        Linear(3, 3, seed=32),
        Linear(3, 3, seed=33),
    )
    reference_layers = (
        Linear(3, 3, seed=31),
        Linear(3, 3, seed=32),
        Linear(3, 3, seed=33),
    )
    fused_input = TensorValue(Tensor.from_nested(inputs_data))
    reference_input = TensorValue(Tensor.from_nested(inputs_data))

    fused_outputs = _fused_qkv_projection(fused_input, *fused_layers)
    reference_outputs = tuple(layer(reference_input) for layer in reference_layers)
    for fused, reference in zip(fused_outputs, reference_outputs, strict=True):
        assert fused.data.data == pytest.approx(reference.data.data)

    weights = (0.3, -0.7, 1.1)
    fused_losses = [
        (output * TensorValue(Tensor.full(output.data.shape, weight))).sum()
        for output, weight in zip(fused_outputs, weights, strict=True)
    ]
    reference_losses = [
        (output * TensorValue(Tensor.full(output.data.shape, weight))).sum()
        for output, weight in zip(reference_outputs, weights, strict=True)
    ]
    (fused_losses[0] + fused_losses[1] + fused_losses[2]).backward()
    (reference_losses[0] + reference_losses[1] + reference_losses[2]).backward()

    assert fused_input.grad.data == pytest.approx(reference_input.grad.data)
    for fused_layer, reference_layer in zip(
        fused_layers, reference_layers, strict=True
    ):
        for fused_parameter, reference_parameter in zip(
            fused_layer.parameters(), reference_layer.parameters(), strict=True
        ):
            assert fused_parameter.grad.data == pytest.approx(
                reference_parameter.grad.data
            )



def test_batched_attention_matches_independent_sequences_and_gradients() -> None:
    batched_layer = MultiHeadSelfAttention(4, 2, seed=71)
    independent_layers = (
        MultiHeadSelfAttention(4, 2, seed=71),
        MultiHeadSelfAttention(4, 2, seed=71),
    )
    data = [
        [0.2, 0.1, -0.3, 0.4],
        [0.5, -0.2, 0.7, 0.1],
        [-0.1, 0.6, 0.2, -0.4],
        [0.3, -0.5, 0.8, 0.2],
        [0.9, 0.1, -0.2, 0.3],
        [-0.4, 0.7, 0.1, 0.5],
    ]
    masks = [[1, 1, 0], [1, 1, 1]]
    batched_input = TensorValue(Tensor.from_nested(data))
    batched_output = batched_layer(
        batched_input, batch_size=2, sequence_length=3, attention_mask=masks
    )
    independent_outputs = []
    independent_inputs = []
    for index, layer in enumerate(independent_layers):
        sample_input = TensorValue(
            Tensor.from_nested(data[index * 3 : (index + 1) * 3])
        )
        independent_inputs.append(sample_input)
        independent_outputs.append(
            layer(
                sample_input,
                batch_size=1,
                sequence_length=3,
                attention_mask=[masks[index]],
            )
        )
    expected = tuple(
        value
        for output in independent_outputs
        for value in output.data.data
    )
    assert batched_output.data.data == pytest.approx(expected)

    batched_output.sum().backward()
    for output in independent_outputs:
        output.sum().backward()
    expected_input_gradient = tuple(
        value
        for sample in independent_inputs
        for value in sample.grad.data
    )
    assert batched_input.grad.data == pytest.approx(expected_input_gradient)
    batched_parameters = batched_layer.parameters()
    first_parameters = independent_layers[0].parameters()
    second_parameters = independent_layers[1].parameters()
    for batched_parameter, first_parameter, second_parameter in zip(
        batched_parameters,
        first_parameters,
        second_parameters,
        strict=True,
    ):
        expected_gradient = tuple(
            first + second
            for first, second in zip(
                first_parameter.grad.data,
                second_parameter.grad.data,
                strict=True,
            )
        )
        assert batched_parameter.grad.data == pytest.approx(expected_gradient)
