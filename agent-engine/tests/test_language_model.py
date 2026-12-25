import pytest

from quoravel_model import (
    LanguageModelError,
    SinusoidalPositionalEncoding,
    Tensor,
    TensorValue,
    TokenEmbedding,
    make_causal_lm_batch,
    masked_cross_entropy,
)


def test_token_embedding_forward_and_repeated_id_gradients() -> None:
    embedding = TokenEmbedding(
        5, 2, weight=Tensor.from_nested([[0, 0], [1, 2], [3, 4], [5, 6], [7, 8]])
    )
    output = embedding([[1, 2], [1, 0]])
    assert output.data.shape == (4, 2)
    assert output.data.data == (1, 2, 3, 4, 1, 2, 0, 0)
    output.sum().backward()
    assert embedding.weight.grad.data == (1, 1, 2, 2, 1, 1, 0, 0, 0, 0)


def test_token_embedding_padding_index_does_not_receive_gradient() -> None:
    embedding = TokenEmbedding(4, 2, padding_idx=0, seed=3)
    embedding([[0, 1], [0, 1]]).sum().backward()
    assert embedding([[0]]) .data.data == (0.0, 0.0)
    assert embedding.weight.grad.data[:2] == (0, 0)
    assert embedding.weight.grad.data[2:4] == (2, 2)


def test_token_embedding_rejects_ragged_and_out_of_range_ids() -> None:
    embedding = TokenEmbedding(4, 3)
    with pytest.raises(LanguageModelError, match="equal lengths"):
        embedding([[1, 2], [3]])
    with pytest.raises(LanguageModelError, match="outside vocabulary"):
        embedding([[4]])


def test_sinusoidal_positions_are_added_per_batch_and_backpropagate() -> None:
    inputs = TensorValue(Tensor.zeros((4, 4)))
    encoding = SinusoidalPositionalEncoding(3, 4)
    output = encoding(inputs, batch_size=2, sequence_length=2)
    assert output.data.data[:4] == output.data.data[8:12]
    assert output.data.data[:4] != output.data.data[4:8]
    output.sum().backward()
    assert inputs.grad.data == (1.0,) * 16


def test_positional_encoding_validates_context_and_shapes() -> None:
    encoding = SinusoidalPositionalEncoding(2, 3)
    with pytest.raises(LanguageModelError, match="max_length"):
        encoding(TensorValue(Tensor.zeros((3, 3))), batch_size=1, sequence_length=3)
    with pytest.raises(LanguageModelError, match="input shape"):
        encoding(TensorValue(Tensor.zeros((2, 3))), batch_size=1, sequence_length=1)


def test_causal_batch_shifts_targets_and_masks_padding() -> None:
    batch = make_causal_lm_batch([[4, 5, 6, 7], [8, 9]], block_size=3, pad_id=0)
    assert batch.input_ids == ((4, 5, 6), (8, 0, 0))
    assert batch.target_ids == ((5, 6, 7), (9, 0, 0))
    assert batch.loss_mask == ((1, 1, 1), (1, 0, 0))


def test_causal_batch_truncation_and_invalid_sequences() -> None:
    with pytest.raises(LanguageModelError, match="exceeds"):
        make_causal_lm_batch([[1, 2, 3, 4]], block_size=2, pad_id=0)
    batch = make_causal_lm_batch(
        [[1, 2, 3, 4]], block_size=2, pad_id=0, truncation=True
    )
    assert batch.target_ids == ((2, 3),)
    with pytest.raises(LanguageModelError, match="at least two"):
        make_causal_lm_batch([[1]], block_size=2, pad_id=0)


def test_masked_cross_entropy_ignores_padding_and_backpropagates() -> None:
    logits = TensorValue(
        Tensor.from_nested([[2.0, 0.0, -1.0], [0.0, 2.0, -1.0], [1.0, 1.0, 1.0]])
    )
    loss = masked_cross_entropy(logits, [[0, 1, 2]], [[1, 1, 0]])
    assert loss.data.shape == ()
    assert loss.data.data[0] > 0
    scaled_loss = loss * TensorValue(Tensor((), (2.0,)))
    scaled_loss.backward()
    assert sum(abs(value) for value in logits.grad.data[6:]) == 0
    assert sum(abs(value) for value in logits.grad.data[:6]) > 0


def test_masked_cross_entropy_rejects_empty_loss_mask() -> None:
    logits = TensorValue(Tensor.ones((2, 3)))
    with pytest.raises(LanguageModelError, match="at least one"):
        masked_cross_entropy(logits, [[0, 1]], [[0, 0]])
