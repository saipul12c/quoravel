"""Deterministic UTF-8 byte tokenizer for the first Quoravel model format.

This is a lossless baseline tokenizer, not a trained BPE tokenizer. Its fixed
byte vocabulary makes every valid Unicode string representable without an
external tokenizer library. A learned subword tokenizer can be introduced as
a versioned implementation later without changing model-engine boundaries.
"""
from __future__ import annotations

import json
import re
from pathlib import Path
from typing import Any

_FORMAT = "quoravel-byte-tokenizer"
_VERSION = 1
_BYTE_VOCAB_SIZE = 256
_DEFAULT_SPECIAL_TOKENS = (
    "<|qv_bos|>",
    "<|qv_eos|>",
    "<|qv_pad|>",
    "<|qv_unk|>",
)


class TokenizerError(ValueError):
    """Raised when tokenizer configuration or token IDs are invalid."""


class ByteTokenizer:
    """Lossless UTF-8 tokenizer with stable byte IDs and reserved special IDs.

    Byte values map directly to IDs 0..255. Special tokens occupy IDs starting
    at 256 in the declared order. The vocabulary is deterministic and does not
    require training data, network access, or third-party model services.
    """

    format_name = _FORMAT
    format_version = _VERSION
    byte_vocab_size = _BYTE_VOCAB_SIZE

    def __init__(self, special_tokens: tuple[str, ...] = _DEFAULT_SPECIAL_TOKENS) -> None:
        if not isinstance(special_tokens, tuple):
            raise TokenizerError("special_tokens must be a tuple of strings")
        if any(not isinstance(token, str) or not token for token in special_tokens):
            raise TokenizerError("special tokens must be non-empty strings")
        if len(set(special_tokens)) != len(special_tokens):
            raise TokenizerError("special tokens must be unique")
        if any(len(token.encode("utf-8")) != len(token) for token in special_tokens):
            raise TokenizerError("special tokens must contain ASCII characters only")
        self.special_tokens = special_tokens
        self._special_to_id = {
            token: _BYTE_VOCAB_SIZE + index for index, token in enumerate(special_tokens)
        }
        self._id_to_special = {token_id: token for token, token_id in self._special_to_id.items()}
        alternatives = sorted(special_tokens, key=len, reverse=True)
        self._special_pattern = (
            re.compile("|".join(re.escape(token) for token in alternatives))
            if alternatives
            else None
        )

    @property
    def vocab_size(self) -> int:
        return _BYTE_VOCAB_SIZE + len(self.special_tokens)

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

    def encode(self, text: str) -> list[int]:
        """Encode text as UTF-8 byte IDs, recognizing declared special tokens."""
        if not isinstance(text, str):
            raise TypeError("text must be a string")
        if self._special_pattern is None:
            return list(text.encode("utf-8"))

        token_ids: list[int] = []
        cursor = 0
        for match in self._special_pattern.finditer(text):
            if match.start() > cursor:
                token_ids.extend(text[cursor:match.start()].encode("utf-8"))
            token_ids.append(self._special_to_id[match.group()])
            cursor = match.end()
        if cursor < len(text):
            token_ids.extend(text[cursor:].encode("utf-8"))
        return token_ids

    def decode(
        self,
        token_ids: list[int] | tuple[int, ...],
        *,
        skip_special_tokens: bool = False,
    ) -> str:
        """Decode token IDs; malformed UTF-8 and out-of-range IDs fail explicitly."""
        if not isinstance(token_ids, (list, tuple)):
            raise TypeError("token_ids must be a list or tuple of integers")
        if not isinstance(skip_special_tokens, bool):
            raise TypeError("skip_special_tokens must be a boolean")

        chunks: list[str] = []
        pending_bytes = bytearray()

        def flush_bytes() -> None:
            if pending_bytes:
                try:
                    chunks.append(pending_bytes.decode("utf-8"))
                except UnicodeDecodeError as exc:
                    raise TokenizerError("token IDs contain invalid UTF-8 byte sequences") from exc
                pending_bytes.clear()

        for token_id in token_ids:
            if isinstance(token_id, bool) or not isinstance(token_id, int):
                raise TokenizerError("token IDs must be integers")
            if 0 <= token_id < _BYTE_VOCAB_SIZE:
                pending_bytes.append(token_id)
            elif token_id in self._id_to_special:
                flush_bytes()
                if not skip_special_tokens:
                    chunks.append(self._id_to_special[token_id])
            else:
                raise TokenizerError(f"token ID out of range: {token_id}")
        flush_bytes()
        return "".join(chunks)

    def to_dict(self) -> dict[str, Any]:
        """Return the versioned, JSON-serializable tokenizer definition."""
        return {
            "format": _FORMAT,
            "version": _VERSION,
            "byte_vocab_size": _BYTE_VOCAB_SIZE,
            "special_tokens": list(self.special_tokens),
        }

    @classmethod
    def from_dict(cls, data: dict[str, Any]) -> ByteTokenizer:
        """Load a tokenizer definition after validating its format and version."""
        if not isinstance(data, dict):
            raise TokenizerError("tokenizer data must be an object")
        if data.get("format") != _FORMAT or data.get("version") != _VERSION:
            raise TokenizerError("unsupported tokenizer format or version")
        if data.get("byte_vocab_size") != _BYTE_VOCAB_SIZE:
            raise TokenizerError("byte vocabulary size does not match this implementation")
        special_tokens = data.get("special_tokens")
        if not isinstance(special_tokens, list):
            raise TokenizerError("special_tokens must be a list")
        try:
            return cls(tuple(special_tokens))
        except (TypeError, ValueError) as exc:
            raise TokenizerError(str(exc)) from exc

    def save(self, path: str | Path) -> None:
        """Persist the tokenizer definition as readable UTF-8 JSON."""
        destination = Path(path)
        destination.write_text(
            json.dumps(self.to_dict(), ensure_ascii=False, indent=2) + "\n",
            encoding="utf-8",
        )

    @classmethod
    def load(cls, path: str | Path) -> ByteTokenizer:
        """Load a tokenizer definition from a JSON file."""
        try:
            data = json.loads(Path(path).read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError) as exc:
            raise TokenizerError(f"could not read tokenizer definition: {exc}") from exc
        return cls.from_dict(data)
