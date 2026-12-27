"""Deterministic byte-level BPE tokenizer trained from local text corpora."""
from __future__ import annotations

import json
import re
import unicodedata
from collections import Counter
from collections.abc import Iterable
from pathlib import Path
from typing import Any

from .tokenizer import TokenizerError

_FORMAT = "quoravel-byte-bpe-tokenizer"
_VERSION = 2
_SUPPORTED_VERSIONS = (1, 2)
_BYTE_VOCAB_SIZE = 256
_DEFAULT_SPECIAL_TOKENS = (
    "<|qv_bos|>",
    "<|qv_eos|>",
    "<|qv_pad|>",
    "<|qv_unk|>",
)


class BPETokenizer:
    """A small, dependency-free byte-level BPE tokenizer.

    Training learns deterministic adjacent-byte/subword merges from supplied
    text. The vocabulary starts with all 256 byte values, so every valid UTF-8
    string remains representable even when the corpus is small.
    """

    format_name = _FORMAT
    format_version = _VERSION

    def __init__(
        self,
        merges: tuple[tuple[bytes, bytes], ...] = (),
        special_tokens: tuple[str, ...] = _DEFAULT_SPECIAL_TOKENS,
        *,
        normalization: str = "none",
        pre_tokenizer: str = "none",
    ) -> None:
        if normalization not in ("none", "NFC"):
            raise TokenizerError("normalization must be 'none' or 'NFC'")
        if pre_tokenizer not in ("none", "unicode"):
            raise TokenizerError("pre_tokenizer must be 'none' or 'unicode'")
        if not isinstance(merges, tuple):
            raise TokenizerError("merges must be a tuple")
        if not isinstance(special_tokens, tuple):
            raise TokenizerError("special_tokens must be a tuple of strings")
        if any(not isinstance(token, str) or not token for token in special_tokens):
            raise TokenizerError("special tokens must be non-empty strings")
        if len(set(special_tokens)) != len(special_tokens):
            raise TokenizerError("special tokens must be unique")
        if any(not token.isascii() for token in special_tokens):
            raise TokenizerError("special tokens must contain ASCII characters only")

        vocabulary = {bytes([value]) for value in range(_BYTE_VOCAB_SIZE)}
        self.merges: tuple[tuple[bytes, bytes], ...] = merges
        self._merge_ranks: dict[tuple[bytes, bytes], int] = {}
        self._token_to_id = {token: index for index, token in enumerate(vocabulary)}
        self._id_to_bytes = {index: token for index, token in enumerate(vocabulary)}
        # Rebuild byte IDs explicitly; set iteration order must never affect the format.
        self._token_to_id = {bytes([value]): value for value in range(_BYTE_VOCAB_SIZE)}
        self._id_to_bytes = {value: bytes([value]) for value in range(_BYTE_VOCAB_SIZE)}

        for rank, pair in enumerate(merges):
            if (
                not isinstance(pair, tuple)
                or len(pair) != 2
                or not all(isinstance(part, bytes) and part for part in pair)
            ):
                raise TokenizerError("each merge must contain two non-empty byte tokens")
            left, right = pair
            if left not in self._token_to_id or right not in self._token_to_id:
                raise TokenizerError("merge references a token that has not been defined")
            merged = left + right
            if merged in self._token_to_id:
                raise TokenizerError("merge creates a duplicate token")
            token_id = _BYTE_VOCAB_SIZE + rank
            self._merge_ranks[pair] = rank
            self._token_to_id[merged] = token_id
            self._id_to_bytes[token_id] = merged

        self.special_tokens = special_tokens
        self.normalization = normalization
        self.pre_tokenizer = pre_tokenizer
        self._special_to_id = {
            token: _BYTE_VOCAB_SIZE + len(merges) + index
            for index, token in enumerate(special_tokens)
        }
        self._id_to_special = {
            token_id: token for token, token_id in self._special_to_id.items()
        }
        alternatives = sorted(special_tokens, key=len, reverse=True)
        self._special_pattern = (
            re.compile("|".join(re.escape(token) for token in alternatives))
            if alternatives
            else None
        )

    @staticmethod
    def _validate_text_config(normalization: str, pre_tokenizer: str) -> None:
        if normalization not in ("none", "NFC"):
            raise TokenizerError("normalization must be 'none' or 'NFC'")
        if pre_tokenizer not in ("none", "unicode"):
            raise TokenizerError("pre_tokenizer must be 'none' or 'unicode'")

    @staticmethod
    def _unicode_category(character: str) -> str:
        if character.isspace():
            return "whitespace"
        category = unicodedata.category(character)[0]
        if category in ("L", "M"):
            return "letters"
        if category == "N":
            return "numbers"
        if category == "P":
            return "punctuation"
        if category == "S":
            return "symbols"
        return "other"

    @classmethod
    def _split_text(cls, text: str, pre_tokenizer: str) -> list[str]:
        if pre_tokenizer == "none" or not text:
            return [text] if text else []
        segments: list[str] = []
        start = 0
        previous = cls._unicode_category(text[0])
        for index in range(1, len(text)):
            current = cls._unicode_category(text[index])
            if current != previous:
                segments.append(text[start:index])
                start = index
                previous = current
        segments.append(text[start:])
        return segments

    def _normalize_text(self, text: str) -> str:
        if self.normalization == "none":
            return text
        return unicodedata.normalize(self.normalization, text)

    @property
    def vocab_size(self) -> int:
        return _BYTE_VOCAB_SIZE + len(self.merges) + len(self.special_tokens)

    @property
    def special_token_ids(self) -> dict[str, int]:
        """Return a copy of the reserved special-token ID mapping."""
        return dict(self._special_to_id)

    def encode_batch(self, texts: list[str] | tuple[str, ...]) -> list[list[int]]:
        """Encode a batch of strings without changing per-item tokenization."""
        if not isinstance(texts, (list, tuple)):
            raise TypeError("texts must be a list or tuple of strings")
        return [self.encode(text) for text in texts]

    def decode_batch(
        self,
        batches: list[list[int] | tuple[int, ...]] | tuple[list[int] | tuple[int, ...], ...],
        *,
        skip_special_tokens: bool = False,
    ) -> list[str]:
        """Decode a batch of token-ID sequences."""
        if not isinstance(batches, (list, tuple)):
            raise TypeError("batches must be a list or tuple of token-ID sequences")
        return [
            self.decode(token_ids, skip_special_tokens=skip_special_tokens)
            for token_ids in batches
        ]

    @classmethod
    def train(
        cls,
        texts: Iterable[str],
        *,
        vocab_size: int = 512,
        min_frequency: int = 2,
        special_tokens: tuple[str, ...] = _DEFAULT_SPECIAL_TOKENS,
        normalization: str = "NFC",
        pre_tokenizer: str = "unicode",
    ) -> BPETokenizer:
        """Learn deterministic byte-level merges inside normalized text segments."""
        cls._validate_text_config(normalization, pre_tokenizer)
        if isinstance(texts, (str, bytes)):
            raise TypeError("texts must be an iterable of strings, not a single string")
        if isinstance(vocab_size, bool) or not isinstance(vocab_size, int):
            raise TypeError("vocab_size must be an integer")
        if not isinstance(special_tokens, tuple):
            raise TokenizerError("special_tokens must be a tuple of strings")
        if any(not isinstance(token, str) or not token for token in special_tokens):
            raise TokenizerError("special tokens must be non-empty strings")
        if len(set(special_tokens)) != len(special_tokens):
            raise TokenizerError("special tokens must be unique")
        if any(not token.isascii() for token in special_tokens):
            raise TokenizerError("special tokens must contain ASCII characters only")
        if vocab_size < _BYTE_VOCAB_SIZE + len(special_tokens):
            raise TokenizerError("vocab_size must fit the byte vocabulary and special tokens")
        if isinstance(min_frequency, bool) or not isinstance(min_frequency, int):
            raise TypeError("min_frequency must be an integer")
        if min_frequency < 2:
            raise TokenizerError("min_frequency must be at least 2")

        corpus = list(texts)
        if any(not isinstance(text, str) for text in corpus):
            raise TypeError("all training examples must be strings")
        sequences: list[list[bytes]] = []
        special_pattern = re.compile(
            "|".join(re.escape(token) for token in sorted(special_tokens, key=len, reverse=True))
        ) if special_tokens else None
        for text in corpus:
            normalized = (
                unicodedata.normalize(normalization, text)
                if normalization != "none" else text
            )
            ordinary_segments: list[str] = []
            if special_pattern is None:
                ordinary_segments.append(normalized)
            else:
                cursor = 0
                for match in special_pattern.finditer(normalized):
                    ordinary_segments.append(normalized[cursor:match.start()])
                    cursor = match.end()
                ordinary_segments.append(normalized[cursor:])
            for ordinary in ordinary_segments:
                for segment in cls._split_text(ordinary, pre_tokenizer):
                    if segment:
                        sequences.append([bytes([value]) for value in segment.encode("utf-8")])
        vocabulary = {bytes([value]) for value in range(_BYTE_VOCAB_SIZE)}
        merges: list[tuple[bytes, bytes]] = []

        while _BYTE_VOCAB_SIZE + len(merges) + len(special_tokens) < vocab_size:
            counts: Counter[tuple[bytes, bytes]] = Counter()
            for sequence in sequences:
                counts.update(zip(sequence, sequence[1:], strict=False))

            candidates = [
                (pair, count)
                for pair, count in counts.items()
                if count >= min_frequency and pair[0] + pair[1] not in vocabulary
            ]
            if not candidates:
                break

            best_pair, _ = min(
                candidates,
                key=lambda item: (-item[1], item[0][0], item[0][1]),
            )
            left, right = best_pair
            merged = left + right
            next_sequences: list[list[bytes]] = []
            for sequence in sequences:
                output: list[bytes] = []
                index = 0
                while index < len(sequence):
                    if (
                        index + 1 < len(sequence)
                        and sequence[index] == left
                        and sequence[index + 1] == right
                    ):
                        output.append(merged)
                        index += 2
                    else:
                        output.append(sequence[index])
                        index += 1
                next_sequences.append(output)
            sequences = next_sequences
            merges.append(best_pair)
            vocabulary.add(merged)

        return cls(
            tuple(merges), special_tokens,
            normalization=normalization, pre_tokenizer=pre_tokenizer,
        )

    def _encode_bytes(self, raw: bytes) -> list[int]:
        sequence = [bytes([value]) for value in raw]
        while len(sequence) > 1:
            ranked = [
                (self._merge_ranks[(left, right)], index)
                for index, (left, right) in enumerate(
                    zip(sequence, sequence[1:], strict=False)
                )
                if (left, right) in self._merge_ranks
            ]
            if not ranked:
                break
            rank = min(ranked)[0]
            left, right = self.merges[rank]
            output: list[bytes] = []
            index = 0
            while index < len(sequence):
                if (
                    index + 1 < len(sequence)
                    and sequence[index] == left
                    and sequence[index + 1] == right
                ):
                    output.append(left + right)
                    index += 2
                else:
                    output.append(sequence[index])
                    index += 1
            sequence = output
        return [self._token_to_id[token] for token in sequence]

    def encode(self, text: str) -> list[int]:
        """Encode UTF-8 text, recognizing configured special tokens."""
        if not isinstance(text, str):
            raise TypeError("text must be a string")
        result: list[int] = []

        def encode_ordinary(value: str) -> None:
            normalized = self._normalize_text(value)
            for segment in self._split_text(normalized, self.pre_tokenizer):
                result.extend(self._encode_bytes(segment.encode("utf-8")))

        if self._special_pattern is None:
            encode_ordinary(text)
            return result
        cursor = 0
        for match in self._special_pattern.finditer(text):
            encode_ordinary(text[cursor:match.start()])
            result.append(self._special_to_id[match.group()])
            cursor = match.end()
        encode_ordinary(text[cursor:])
        return result

    def decode(
        self,
        token_ids: list[int] | tuple[int, ...],
        *,
        skip_special_tokens: bool = False,
    ) -> str:
        """Decode token IDs, rejecting invalid IDs and malformed UTF-8."""
        if not isinstance(token_ids, (list, tuple)):
            raise TypeError("token_ids must be a list or tuple of integers")
        if not isinstance(skip_special_tokens, bool):
            raise TypeError("skip_special_tokens must be a boolean")
        chunks: list[str] = []
        pending = bytearray()

        def flush() -> None:
            if pending:
                try:
                    chunks.append(pending.decode("utf-8"))
                except UnicodeDecodeError as exc:
                    raise TokenizerError("token IDs contain invalid UTF-8 byte sequences") from exc
                pending.clear()

        for token_id in token_ids:
            if isinstance(token_id, bool) or not isinstance(token_id, int):
                raise TokenizerError("token IDs must be integers")
            if token_id in self._id_to_bytes:
                pending.extend(self._id_to_bytes[token_id])
            elif token_id in self._id_to_special:
                flush()
                if not skip_special_tokens:
                    chunks.append(self._id_to_special[token_id])
            else:
                raise TokenizerError(f"token ID out of range: {token_id}")
        flush()
        return "".join(chunks)

    def to_dict(self) -> dict[str, Any]:
        """Return a versioned JSON-compatible tokenizer definition."""
        return {
            "format": _FORMAT,
            "version": _VERSION,
            "base_vocab_size": _BYTE_VOCAB_SIZE,
            "merges": [[left.hex(), right.hex()] for left, right in self.merges],
            "special_tokens": list(self.special_tokens),
            "normalization": self.normalization,
            "pre_tokenizer": self.pre_tokenizer,
        }

    @classmethod
    def from_dict(cls, data: dict[str, Any]) -> BPETokenizer:
        """Load and validate a serialized BPE vocabulary."""
        if not isinstance(data, dict):
            raise TokenizerError("tokenizer data must be an object")
        version = data.get("version")
        if (
            data.get("format") != _FORMAT
            or isinstance(version, bool)
            or version not in _SUPPORTED_VERSIONS
        ):
            raise TokenizerError("unsupported BPE tokenizer format or version")
        if data.get("base_vocab_size") != _BYTE_VOCAB_SIZE:
            raise TokenizerError("base vocabulary size does not match this implementation")
        raw_merges = data.get("merges")
        raw_specials = data.get("special_tokens")
        if not isinstance(raw_merges, list) or not isinstance(raw_specials, list):
            raise TokenizerError("merges and special_tokens must be lists")
        try:
            if any(
                not isinstance(pair, list)
                or len(pair) != 2
                or not all(isinstance(part, str) for part in pair)
                for pair in raw_merges
            ):
                raise TokenizerError("each serialized merge must contain two hex strings")
            merges = tuple((bytes.fromhex(pair[0]), bytes.fromhex(pair[1])) for pair in raw_merges)
            if version == 1:
                normalization, pre_tokenizer = "none", "none"
            else:
                normalization = data.get("normalization")
                pre_tokenizer = data.get("pre_tokenizer")
                cls._validate_text_config(normalization, pre_tokenizer)
            return cls(
                merges, tuple(raw_specials),
                normalization=normalization, pre_tokenizer=pre_tokenizer,
            )
        except TokenizerError:
            raise
        except (ValueError, TypeError, IndexError) as exc:
            raise TokenizerError("invalid serialized BPE merge data") from exc

    def save(self, path: str | Path) -> None:
        """Save the learned vocabulary and merge ranks as UTF-8 JSON."""
        Path(path).write_text(
            json.dumps(self.to_dict(), ensure_ascii=False, indent=2) + "\n",
            encoding="utf-8",
        )

    @classmethod
    def load(cls, path: str | Path) -> BPETokenizer:
        """Load a tokenizer definition from JSON."""
        try:
            data = json.loads(Path(path).read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError) as exc:
            raise TokenizerError(f"could not read BPE tokenizer definition: {exc}") from exc
        return cls.from_dict(data)
