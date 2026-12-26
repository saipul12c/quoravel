"""Model-ready padding, truncation, and attention masks for Quoravel tokenizers."""
from __future__ import annotations

from .bpe import BPETokenizer
from .tokenizer import ByteTokenizer, TokenizerError

Tokenizer = ByteTokenizer | BPETokenizer


def prepare_batch(
    tokenizer: Tokenizer,
    texts: list[str] | tuple[str, ...],
    *,
    padding: bool = True,
    truncation: bool = False,
    max_length: int | None = None,
    add_bos: bool = False,
    add_eos: bool = False,
) -> dict[str, list[list[int]] | list[int]]:
    """Encode text into input IDs, attention masks, and lengths.

    Padding uses the tokenizer's declared PAD ID. Truncation reserves room for
    requested BOS/EOS tokens. The mask is 1 for real tokens and 0 for padding.
    """
    if not isinstance(tokenizer, (ByteTokenizer, BPETokenizer)):
        raise TypeError("tokenizer must be a Quoravel ByteTokenizer or BPETokenizer")
    if not isinstance(texts, (list, tuple)) or any(not isinstance(text, str) for text in texts):
        raise TypeError("texts must be a list or tuple of strings")
    if not texts:
        raise TokenizerError("cannot prepare an empty text batch")
    if not isinstance(padding, bool) or not isinstance(truncation, bool):
        raise TypeError("padding and truncation must be booleans")
    if not isinstance(add_bos, bool) or not isinstance(add_eos, bool):
        raise TypeError("add_bos and add_eos must be booleans")
    if max_length is not None and (
        isinstance(max_length, bool) or not isinstance(max_length, int) or max_length <= 0
    ):
        raise TokenizerError("max_length must be a positive integer")

    special_ids = tokenizer.special_token_ids
    required = []
    if add_bos:
        if "<|qv_bos|>" not in special_ids:
            raise TokenizerError("tokenizer has no BOS special token")
        required.append(special_ids["<|qv_bos|>"])
    if add_eos:
        if "<|qv_eos|>" not in special_ids:
            raise TokenizerError("tokenizer has no EOS special token")
        required.append(special_ids["<|qv_eos|>"])
    if padding and "<|qv_pad|>" not in special_ids:
        raise TokenizerError("tokenizer has no PAD special token")
    pad_id = special_ids.get("<|qv_pad|>", 0)
    if max_length is not None and max_length < len(required):
        raise TokenizerError("max_length must leave room for requested BOS/EOS tokens")

    sequences: list[list[int]] = []
    for text in texts:
        ids = tokenizer.encode(text)
        prefix = [special_ids["<|qv_bos|>"]] if add_bos else []
        suffix = [special_ids["<|qv_eos|>"]] if add_eos else []
        if max_length is not None and len(ids) + len(prefix) + len(suffix) > max_length:
            if not truncation:
                raise TokenizerError("encoded sequence exceeds max_length; enable truncation")
            ids = ids[: max_length - len(prefix) - len(suffix)]
        sequence = prefix + ids + suffix
        sequences.append(sequence)

    target_length = max(len(sequence) for sequence in sequences)
    if max_length is not None and padding:
        target_length = max_length
    if padding:
        input_ids = [
            sequence + [pad_id] * (target_length - len(sequence)) for sequence in sequences
        ]
        attention_mask = [
            [1] * len(sequence) + [0] * (target_length - len(sequence))
            for sequence in sequences
        ]
    else:
        input_ids = sequences
        attention_mask = [[1] * len(sequence) for sequence in sequences]
    return {
        "input_ids": input_ids,
        "attention_mask": attention_mask,
        "lengths": [len(sequence) for sequence in sequences],
    }
