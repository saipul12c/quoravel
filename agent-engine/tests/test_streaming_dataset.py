"""Tests for bounded-memory token sequence datasets."""

import pytest

from quoravel_model import DatasetError, JSONLTokenDataset


def test_jsonl_token_dataset_streams_and_reiterates(tmp_path) -> None:
    path = tmp_path / "tokens.jsonl"
    path.write_text("[1, 2, 3]\n[4, 5]\n", encoding="utf-8")
    dataset = JSONLTokenDataset(path, vocab_size=8)
    assert list(dataset) == [(1, 2, 3), (4, 5)]
    assert list(dataset) == [(1, 2, 3), (4, 5)]
    assert len(dataset.fingerprint()) == 64


def test_jsonl_token_dataset_rejects_invalid_records(tmp_path) -> None:
    path = tmp_path / "bad.jsonl"
    path.write_text("[1, true, 3]\n", encoding="utf-8")
    with pytest.raises(DatasetError, match="outside the vocabulary"):
        list(JSONLTokenDataset(path, vocab_size=8))


def test_jsonl_token_dataset_enforces_line_and_sequence_limits(tmp_path) -> None:
    path = tmp_path / "large.jsonl"
    path.write_text("[1, 2, 3, 4]\n", encoding="utf-8")
    with pytest.raises(DatasetError, match="max_line_bytes"):
        list(JSONLTokenDataset(path, vocab_size=8, max_line_bytes=5))
    with pytest.raises(DatasetError, match="max_sequence_length"):
        list(JSONLTokenDataset(path, vocab_size=8, max_sequence_length=3))


def test_jsonl_token_dataset_rejects_empty_and_malformed_files(tmp_path) -> None:
    path = tmp_path / "empty.jsonl"
    path.write_text("\n  \n", encoding="utf-8")
    with pytest.raises(DatasetError, match="at least one"):
        list(JSONLTokenDataset(path, vocab_size=8))
    path.write_text("{bad json}\n", encoding="utf-8")
    with pytest.raises(DatasetError, match="valid UTF-8 JSON"):
        list(JSONLTokenDataset(path, vocab_size=8))


def test_jsonl_token_dataset_requires_existing_file_and_valid_limits(tmp_path) -> None:
    with pytest.raises(DatasetError, match="does not exist"):
        JSONLTokenDataset(tmp_path / "missing.jsonl", vocab_size=8)
    path = tmp_path / "data.jsonl"
    path.write_text("[1, 2]\n", encoding="utf-8")
    with pytest.raises(DatasetError, match="vocab_size"):
        JSONLTokenDataset(path, vocab_size=0)
