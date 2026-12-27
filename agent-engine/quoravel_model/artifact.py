"""Portable, integrity-checked native Transformer model artifacts and registry."""
from __future__ import annotations

import hashlib
import hmac
import json
import os
import re
import shutil
import tempfile
from collections.abc import Mapping
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from .bpe import BPETokenizer
from .checkpoint import CheckpointError, load_checkpoint, save_checkpoint
from .optim import SGD
from .tokenizer import ByteTokenizer
from .transformer import TransformerLanguageModel

_FORMAT = "quoravel-native-model-artifact"
_VERSION = 1
_MAX_FILE_BYTES = 256 * 1024 * 1024
_MAX_MANIFEST_BYTES = 1024 * 1024
_MODEL_ID = re.compile(r"^[a-zA-Z0-9][a-zA-Z0-9._-]{0,127}$")
_FILES = ("model.qvc", "tokenizer.json")


class ArtifactError(ValueError):
    """Raised when a model artifact is invalid or unsafe."""


@dataclass(frozen=True)
class LoadedModelArtifact:
    """A validated native model, tokenizer, optimizer, and artifact metadata."""

    model: TransformerLanguageModel
    tokenizer: ByteTokenizer | BPETokenizer
    optimizer: SGD
    metadata: dict[str, Any]
    manifest: dict[str, Any]


def _canonical_json(value: object) -> bytes:
    try:
        return json.dumps(
            value, ensure_ascii=False, allow_nan=False, sort_keys=True,
            separators=(",", ":"),
        ).encode("utf-8")
    except (TypeError, ValueError) as error:
        raise ArtifactError("artifact contains unsupported JSON values") from error


def _reject_duplicate_keys(pairs: list[tuple[str, Any]]) -> dict[str, Any]:
    result: dict[str, Any] = {}
    for key, value in pairs:
        if key in result:
            raise ArtifactError(f"artifact JSON contains duplicate key: {key}")
        result[key] = value
    return result


def _read_json(path: Path, limit: int) -> dict[str, Any]:
    try:
        if path.is_symlink() or not path.is_file():
            raise ArtifactError(f"artifact entry is not a regular file: {path.name}")
        if path.stat().st_size > limit:
            raise ArtifactError(f"artifact file exceeds size limit: {path.name}")
        value = json.loads(path.read_bytes(), object_pairs_hook=_reject_duplicate_keys)
    except ArtifactError:
        raise
    except (OSError, UnicodeDecodeError, json.JSONDecodeError) as error:
        raise ArtifactError(f"could not read artifact JSON {path.name}: {error}") from error
    if not isinstance(value, dict):
        raise ArtifactError(f"artifact JSON root must be an object: {path.name}")
    return value


def _reject_symlink_components(path: Path) -> None:
    absolute = path.absolute()
    current = Path(absolute.anchor)
    for part in absolute.parts[1:]:
        current = current / part
        if current.is_symlink():
            raise ArtifactError(f"symlink paths are not allowed: {current}")


def _tokenizer_from_dict(data: dict[str, Any]) -> ByteTokenizer | BPETokenizer:
    tokenizer_format = data.get("format")
    try:
        if tokenizer_format == ByteTokenizer.format_name:
            return ByteTokenizer.from_dict(data)
        if tokenizer_format == BPETokenizer.format_name:
            return BPETokenizer.from_dict(data)
    except (TypeError, ValueError) as error:
        raise ArtifactError(f"invalid tokenizer definition: {error}") from error
    raise ArtifactError("unsupported tokenizer format")


def save_model_artifact(
    destination: str | os.PathLike[str],
    model: TransformerLanguageModel,
    tokenizer: ByteTokenizer | BPETokenizer,
    optimizer: SGD,
    *,
    metadata: Mapping[str, Any] | None = None,
) -> None:
    """Write a new immutable artifact directory using an atomic directory rename."""
    if not isinstance(model, TransformerLanguageModel):
        raise TypeError("native artifacts currently support TransformerLanguageModel")
    if not isinstance(tokenizer, (ByteTokenizer, BPETokenizer)):
        raise TypeError("tokenizer must be ByteTokenizer or BPETokenizer")
    if model.vocab_size != tokenizer.vocab_size:
        raise ArtifactError("model and tokenizer vocabulary sizes do not match")
    if not isinstance(optimizer, SGD):
        raise TypeError("optimizer must be SGD")
    if metadata is None:
        metadata_dict: dict[str, Any] = {}
    elif isinstance(metadata, Mapping) and all(isinstance(key, str) for key in metadata):
        metadata_dict = dict(metadata)
    else:
        raise ArtifactError("metadata must be a mapping with string keys")
    _canonical_json(metadata_dict)

    target = Path(destination)
    _reject_symlink_components(target.parent)
    _reject_symlink_components(target)
    if target.exists():
        raise ArtifactError("artifact destination already exists; artifacts are immutable")
    target.parent.mkdir(parents=True, exist_ok=True)
    temporary = Path(tempfile.mkdtemp(prefix=f".{target.name}.", dir=target.parent))
    try:
        checkpoint_path = temporary / "model.qvc"
        tokenizer_path = temporary / "tokenizer.json"
        save_checkpoint(checkpoint_path, model, optimizer, metadata=metadata_dict)
        tokenizer_bytes = _canonical_json(tokenizer.to_dict()) + b"\n"
        tokenizer_path.write_bytes(tokenizer_bytes)
        checkpoint_bytes = checkpoint_path.read_bytes()
        checkpoint_doc = _read_json(checkpoint_path, _MAX_FILE_BYTES)
        model_config = {
            key: value for key, value in checkpoint_doc["model"].items()
            if key != "parameters"
        }
        manifest = {
            "format": _FORMAT,
            "version": _VERSION,
            "model": model_config,
            "tokenizer": {
                "format": tokenizer.format_name,
                "version": tokenizer.format_version,
                "vocab_size": tokenizer.vocab_size,
            },
            "optimizer": {
                "type": "SGD",
                "learning_rate": optimizer.learning_rate,
                "weight_decay": optimizer.weight_decay,
            },
            "files": {
                "model.qvc": {
                    "size": len(checkpoint_bytes),
                    "sha256": hashlib.sha256(checkpoint_bytes).hexdigest(),
                },
                "tokenizer.json": {
                    "size": len(tokenizer_bytes),
                    "sha256": hashlib.sha256(tokenizer_bytes).hexdigest(),
                },
            },
            "metadata": metadata_dict,
        }
        (temporary / "manifest.json").write_bytes(_canonical_json(manifest) + b"\n")
        _reject_symlink_components(target)
        if target.exists():
            raise ArtifactError("artifact destination appeared during save")
        os.replace(temporary, target)
    except (OSError, CheckpointError) as error:
        raise ArtifactError(f"could not write model artifact: {error}") from error
    finally:
        if temporary.exists():
            shutil.rmtree(temporary, ignore_errors=True)


def load_model_artifact(source: str | os.PathLike[str]) -> LoadedModelArtifact:
    """Validate all artifact files before reconstructing model parameters."""
    directory = Path(source)
    _reject_symlink_components(directory)
    if directory.is_symlink() or not directory.is_dir():
        raise ArtifactError("artifact path must be a regular directory")
    try:
        entries = {item.name for item in directory.iterdir()}
    except OSError as error:
        raise ArtifactError(f"could not inspect artifact directory: {error}") from error
    if entries != {*_FILES, "manifest.json"}:
        raise ArtifactError("artifact directory contains missing or unexpected entries")

    manifest = _read_json(directory / "manifest.json", _MAX_MANIFEST_BYTES)
    if manifest.get("format") != _FORMAT or manifest.get("version") != _VERSION:
        raise ArtifactError("unsupported native artifact format or version")
    files = manifest.get("files")
    if not isinstance(files, dict) or set(files) != set(_FILES):
        raise ArtifactError("artifact file manifest is invalid")

    for name in _FILES:
        path = directory / name
        _reject_symlink_components(path)
        try:
            if path.is_symlink() or not path.is_file():
                raise ArtifactError(f"artifact entry is not a regular file: {name}")
            size = path.stat().st_size
            if size > _MAX_FILE_BYTES:
                raise ArtifactError(f"artifact file exceeds size limit: {name}")
            raw = path.read_bytes()
        except OSError as error:
            raise ArtifactError(f"could not read artifact file {name}: {error}") from error
        expected = files[name]
        if not isinstance(expected, dict):
            raise ArtifactError(f"artifact checksum entry is invalid: {name}")
        if expected.get("size") != len(raw):
            raise ArtifactError(f"artifact file size mismatch: {name}")
        actual = hashlib.sha256(raw).hexdigest()
        digest = expected.get("sha256")
        if not isinstance(digest, str) or not hmac.compare_digest(digest, actual):
            raise ArtifactError(f"artifact checksum mismatch: {name}")

    checkpoint_path = directory / "model.qvc"
    checkpoint = _read_json(checkpoint_path, _MAX_FILE_BYTES)
    saved_model = checkpoint.get("model")
    saved_optimizer = checkpoint.get("optimizer")
    if not isinstance(saved_model, dict) or not isinstance(saved_optimizer, dict):
        raise ArtifactError("checkpoint model or optimizer section is invalid")
    model_config = {key: value for key, value in saved_model.items() if key != "parameters"}
    if manifest.get("model") != model_config:
        raise ArtifactError("manifest model configuration does not match checkpoint")
    if saved_model.get("type") != "TransformerLanguageModel":
        raise ArtifactError("artifact model architecture is not supported")
    if saved_optimizer.get("type") != "SGD":
        raise ArtifactError("artifact optimizer is not supported")

    tokenizer_data = _read_json(directory / "tokenizer.json", _MAX_FILE_BYTES)
    tokenizer = _tokenizer_from_dict(tokenizer_data)
    tokenizer_info = manifest.get("tokenizer")
    if not isinstance(tokenizer_info, dict) or tokenizer_info != {
        "format": tokenizer.format_name,
        "version": tokenizer.format_version,
        "vocab_size": tokenizer.vocab_size,
    }:
        raise ArtifactError("manifest tokenizer configuration does not match tokenizer file")

    config = model_config
    try:
        model = TransformerLanguageModel(
            vocab_size=config["vocab_size"],
            model_dim=config["model_dim"],
            num_heads=config["num_heads"],
            num_layers=config["num_layers"],
            feed_forward_dim=config["feed_forward_dim"],
            max_length=config["max_length"],
            padding_idx=config["padding_idx"],
            seed=0,
        )
        optimizer = SGD(
            model.parameters(),
            learning_rate=saved_optimizer["learning_rate"],
            weight_decay=saved_optimizer["weight_decay"],
        )
        restored_metadata = load_checkpoint(checkpoint_path, model, optimizer)
    except (KeyError, TypeError, ValueError, CheckpointError) as error:
        raise ArtifactError(f"could not reconstruct native model artifact: {error}") from error
    if model.vocab_size != tokenizer.vocab_size:
        raise ArtifactError("restored model and tokenizer vocabulary sizes do not match")
    if manifest.get("optimizer") != saved_optimizer:
        raise ArtifactError("manifest optimizer configuration does not match checkpoint")
    metadata = manifest.get("metadata")
    if not isinstance(metadata, dict) or metadata != restored_metadata:
        raise ArtifactError("manifest metadata does not match checkpoint metadata")
    return LoadedModelArtifact(model, tokenizer, optimizer, metadata, manifest)


class ModelRegistry:
    """Filesystem registry for immutable, locally stored native model artifacts."""

    def __init__(self, root: str | os.PathLike[str]) -> None:
        self.root = Path(root).absolute()
        _reject_symlink_components(self.root)
        self.root.mkdir(parents=True, exist_ok=True)
        if self.root.is_symlink() or not self.root.is_dir():
            raise ArtifactError("registry root must be a regular directory")

    @staticmethod
    def validate_model_id(model_id: str) -> str:
        if not isinstance(model_id, str) or not _MODEL_ID.fullmatch(model_id):
            raise ArtifactError(
                "model ID must use 1-128 letters, digits, dots, underscores or hyphens"
            )
        if model_id in {".", ".."}:
            raise ArtifactError("model ID is invalid")
        return model_id

    def register(
        self,
        model_id: str,
        model: TransformerLanguageModel,
        tokenizer: ByteTokenizer | BPETokenizer,
        optimizer: SGD,
        *,
        metadata: Mapping[str, Any] | None = None,
    ) -> Path:
        """Register a new model ID; existing IDs are never overwritten."""
        identifier = self.validate_model_id(model_id)
        destination = self.root / identifier
        save_model_artifact(destination, model, tokenizer, optimizer, metadata=metadata)
        return destination

    def list_models(self) -> tuple[str, ...]:
        """Return valid model IDs whose artifact directories contain manifests."""
        _reject_symlink_components(self.root)
        models: list[str] = []
        for entry in self.root.iterdir():
            if entry.is_symlink() or not entry.is_dir():
                continue
            if not _MODEL_ID.fullmatch(entry.name):
                continue
            if (entry / "manifest.json").is_file() and not (entry / "manifest.json").is_symlink():
                models.append(entry.name)
        return tuple(sorted(models))


    def search(self, query: str) -> tuple[str, ...]:
        """Search registered IDs and manifest metadata using a case-insensitive query."""
        if not isinstance(query, str) or not query.strip():
            raise ValueError("search query must be a non-empty string")
        needle = query.casefold()
        matches: list[str] = []
        for model_id in self.list_models():
            manifest = _read_json(self.root / model_id / "manifest.json", _MAX_MANIFEST_BYTES)
            metadata = manifest.get("metadata", {})
            searchable = model_id + " " + json.dumps(
                metadata, ensure_ascii=False, sort_keys=True
            )
            if needle in searchable.casefold():
                matches.append(model_id)
        return tuple(matches)

    def load(self, model_id: str) -> LoadedModelArtifact:
        """Load a registered model after full artifact integrity validation."""
        identifier = self.validate_model_id(model_id)
        path = self.root / identifier
        _reject_symlink_components(path)
        return load_model_artifact(path)
