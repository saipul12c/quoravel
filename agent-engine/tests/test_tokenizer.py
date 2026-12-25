import json

import pytest

from quoravel_model import ByteTokenizer, TokenizerError


def test_byte_tokenizer_round_trips_ascii_and_unicode() -> None:
    tokenizer = ByteTokenizer()
    text = "Quoravel — AI bahasa Indonesia 🇮🇩 漢字"
    assert tokenizer.decode(tokenizer.encode(text)) == text


def test_byte_ids_are_stable_and_cover_all_bytes() -> None:
    tokenizer = ByteTokenizer()
    assert tokenizer.encode("A") == [65]
    assert tokenizer.vocab_size == 260
    assert tokenizer.decode([0x41, 0xC3, 0xA9]) == "Aé"


def test_special_tokens_use_reserved_ids_and_can_be_skipped() -> None:
    tokenizer = ByteTokenizer()
    encoded = tokenizer.encode("hello<|qv_bos|>world")
    assert encoded == [104, 101, 108, 108, 111, 256, 119, 111, 114, 108, 100]
    assert tokenizer.decode(encoded) == "hello<|qv_bos|>world"
    assert tokenizer.decode(encoded, skip_special_tokens=True) == "helloworld"


def test_special_tokens_are_not_partially_matched() -> None:
    tokenizer = ByteTokenizer(("<|qv|>", "<|qv_bos|>"))
    assert tokenizer.encode("<|qv_bos|>") == [257]


def test_invalid_token_ids_fail_explicitly() -> None:
    tokenizer = ByteTokenizer()
    with pytest.raises(TokenizerError, match="out of range"):
        tokenizer.decode([999])
    with pytest.raises(TokenizerError, match="integers"):
        tokenizer.decode([True])


def test_invalid_utf8_sequence_is_rejected() -> None:
    with pytest.raises(TokenizerError, match="invalid UTF-8"):
        ByteTokenizer().decode([0xFF])


def test_tokenizer_definition_round_trips(tmp_path) -> None:
    tokenizer = ByteTokenizer()
    path = tmp_path / "tokenizer.json"
    tokenizer.save(path)
    loaded = ByteTokenizer.load(path)
    assert loaded.to_dict() == tokenizer.to_dict()
    assert loaded.decode(loaded.encode("model Quoravel")) == "model Quoravel"


def test_unknown_format_and_duplicate_special_tokens_are_rejected() -> None:
    with pytest.raises(TokenizerError, match="unsupported"):
        ByteTokenizer.from_dict({"format": "other", "version": 1})
    with pytest.raises(TokenizerError, match="unique"):
        ByteTokenizer(("<|same|>", "<|same|>"))


def test_tokenizer_definition_is_stable_json() -> None:
    tokenizer = ByteTokenizer()
    assert json.loads(json.dumps(tokenizer.to_dict())) == tokenizer.to_dict()
