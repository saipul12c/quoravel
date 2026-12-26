import json

import pytest

from quoravel_model import BPETokenizer, ByteTokenizer, TokenizerError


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


def test_bpe_training_learns_repeated_merges_and_reduces_tokens() -> None:
    corpus = ["quoravel model engine"] * 8
    tokenizer = BPETokenizer.train(corpus, vocab_size=300)
    text = "quoravel model engine"
    encoded = tokenizer.encode(text)
    assert tokenizer.decode(encoded) == text
    assert len(encoded) < len(text.encode("utf-8"))
    assert tokenizer.merges


def test_bpe_training_is_deterministic() -> None:
    corpus = ["abababab", "babababa", "abababab"]
    first = BPETokenizer.train(corpus, vocab_size=280)
    second = BPETokenizer.train(corpus, vocab_size=280)
    assert first.to_dict() == second.to_dict()


def test_bpe_unicode_special_tokens_and_skipping() -> None:
    tokenizer = BPETokenizer.train(
        ["halo dunia halo dunia"] * 5,
        vocab_size=280,
    )
    text = "halo dunia 🇮🇩<|qv_bos|>Quoravel"
    encoded = tokenizer.encode(text)
    assert tokenizer.decode(encoded) == text
    assert tokenizer.decode(encoded, skip_special_tokens=True) == "halo dunia 🇮🇩Quoravel"


def test_bpe_serialization_round_trip(tmp_path) -> None:
    tokenizer = BPETokenizer.train(["quoravel quoravel"] * 5, vocab_size=280)
    path = tmp_path / "bpe.json"
    tokenizer.save(path)
    loaded = BPETokenizer.load(path)
    assert loaded.to_dict() == tokenizer.to_dict()
    assert loaded.decode(loaded.encode("quoravel")) == "quoravel"


def test_bpe_rejects_invalid_training_options() -> None:
    with pytest.raises(TypeError, match="iterable"):
        BPETokenizer.train("not a corpus")
    with pytest.raises(TokenizerError, match="min_frequency"):
        BPETokenizer.train(["abc"], min_frequency=1)
    with pytest.raises(TokenizerError, match="vocab_size"):
        BPETokenizer.train(["abc"], vocab_size=200)


def test_bpe_rejects_corrupt_merge_definitions() -> None:
    with pytest.raises(TokenizerError, match="merge references"):
        BPETokenizer.from_dict({
            "format": "quoravel-byte-bpe-tokenizer",
            "version": 1,
            "base_vocab_size": 256,
            "merges": [["6162", "63"]],
            "special_tokens": [],
        })



@pytest.mark.parametrize(
    "tokenizer",
    [ByteTokenizer(), BPETokenizer.train(["batch batch"] * 3, vocab_size=280)],
)
def test_tokenizer_batch_api_matches_single_item_calls(tokenizer) -> None:
    texts = ["Quoravel", "Bahasa Indonesia 🇮🇩", "", "漢字"]
    encoded = tokenizer.encode_batch(texts)
    assert encoded == [tokenizer.encode(text) for text in texts]
    assert tokenizer.decode_batch(encoded) == texts


def test_tokenizer_batch_api_validates_outer_inputs() -> None:
    tokenizer = ByteTokenizer()
    with pytest.raises(TypeError, match="list or tuple"):
        tokenizer.encode_batch("not a batch")
    with pytest.raises(TypeError, match="list or tuple"):
        tokenizer.decode_batch([1, 2, 3])


def test_bpe_exposes_stable_special_token_ids() -> None:
    tokenizer = BPETokenizer()
    ids = tokenizer.special_token_ids
    assert ids["<|qv_bos|>"] == 256
    ids["<|qv_bos|>"] = -1
    assert tokenizer.special_token_ids["<|qv_bos|>"] == 256


def test_bpe_training_rejects_invalid_special_tokens_before_training() -> None:
    with pytest.raises(TokenizerError, match="tuple"):
        BPETokenizer.train(["hello"], special_tokens=["<|bad|>"])
    with pytest.raises(TokenizerError, match="unique"):
        BPETokenizer.train(["hello"], special_tokens=("<|same|>", "<|same|>"))
