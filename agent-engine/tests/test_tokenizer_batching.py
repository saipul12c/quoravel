import pytest

from quoravel_model import BPETokenizer, ByteTokenizer, TokenizerError, prepare_batch


@pytest.mark.parametrize("tokenizer", [ByteTokenizer(), BPETokenizer.train(["halo dunia"] * 3)])
def test_prepare_batch_adds_special_tokens_and_attention_masks(tokenizer) -> None:
    result = prepare_batch(
        tokenizer, ["halo", "dunia"], add_bos=True, add_eos=True,
        padding=True, max_length=8,
    )
    bos = tokenizer.special_token_ids["<|qv_bos|>"]
    eos = tokenizer.special_token_ids["<|qv_eos|>"]
    pad = tokenizer.special_token_ids["<|qv_pad|>"]
    assert result["input_ids"][0][0] == bos
    assert result["input_ids"][0][result["lengths"][0] - 1] == eos
    assert result["input_ids"][0][-1] == pad
    assert result["attention_mask"][0][-1] == 0
    expected_lengths = [
        len(tokenizer.encode("halo")) + 2,
        len(tokenizer.encode("dunia")) + 2,
    ]
    assert result["lengths"] == expected_lengths


def test_prepare_batch_supports_truncation_and_fixed_padding() -> None:
    result = prepare_batch(
        ByteTokenizer(), ["abcdef", "xy"], max_length=5, truncation=True, padding=True
    )
    assert result["input_ids"] == [[97, 98, 99, 100, 101], [120, 121, 258, 258, 258]]
    assert result["attention_mask"] == [[1, 1, 1, 1, 1], [1, 1, 0, 0, 0]]


def test_prepare_batch_rejects_invalid_lengths_and_missing_special_tokens() -> None:
    with pytest.raises(TokenizerError, match="exceeds max_length"):
        prepare_batch(ByteTokenizer(), ["too long"], max_length=2)
    tokenizer = ByteTokenizer(special_tokens=("<|qv_pad|>",))
    with pytest.raises(TokenizerError, match="BOS"):
        prepare_batch(tokenizer, ["hello"], add_bos=True)


def test_prepare_batch_requires_room_for_requested_special_tokens() -> None:
    with pytest.raises(TokenizerError, match="room"):
        prepare_batch(
            ByteTokenizer(), ["x"], max_length=1, truncation=True, add_bos=True, add_eos=True
        )
