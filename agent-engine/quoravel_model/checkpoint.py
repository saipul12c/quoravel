"""Versioned, integrity-checked JSON checkpoints for Quoravel Linear models."""
from __future__ import annotations

import hashlib
import hmac
import json
import math
import os
import tempfile
from collections.abc import Mapping
from pathlib import Path
from typing import Any

from .nn import Linear
from .optim import SGD
from .tensor import Tensor


_FORMAT = "quoravel-model-checkpoint"
_VERSION = 1
_MAX_CHECKPOINT_BYTES = 256 * 1024 * 1024


class CheckpointError(ValueError):
    """Raised when a checkpoint cannot be safely saved or restored."""


def _canonical_json(value: object) -> bytes:
    try:
        return json.dumps(
            value,
            ensure_ascii=False,
            allow_nan=False,
            sort_keys=True,
            separators=(",", ":"),
        ).encode("utf-8")
    except (TypeError, ValueError) as error:
        raise CheckpointError("checkpoint contains unsupported JSON values") from error


def _reject_duplicate_keys(pairs: list[tuple[str, Any]]) -> dict[str, Any]:
    result: dict[str, Any] = {}
    for key, value in pairs:
        if key in result:
            raise CheckpointError(f"checkpoint contains duplicate key: {key}")
        result[key] = value
    return result


def _metadata(value: Mapping[str, Any] | None) -> dict[str, Any]:
    if value is None:
        return {}
    if not isinstance(value, Mapping) or any(not isinstance(key, str) for key in value):
        raise CheckpointError("metadata must be a mapping with string keys")
    copied = dict(value)
    _canonical_json(copied)
    return copied


def _payload(model: Linear, optimizer: SGD, metadata: Mapping[str, Any] | None) -> dict[str, Any]:
    if not isinstance(model, Linear):
        raise TypeError("checkpoint currently supports Linear models")
    if not isinstance(optimizer, SGD):
        raise TypeError("checkpoint currently supports SGD optimizers")
    parameters = model.parameters()
    if tuple(optimizer.parameters) != parameters:
        raise CheckpointError("optimizer parameters must match model parameters in stable order")
    return {
        "format": _FORMAT,
        "version": _VERSION,
        "model": {
            "type": "Linear",
            "in_features": model.in_features,
            "out_features": model.out_features,
            "bias": model.bias is not None,
            "parameters": [
                {
                    "name": name,
                    "shape": list(parameter.data.shape),
                    "values": list(parameter.data.data),
                }
                for name, parameter in zip(
                    ("weight", "bias") if model.bias is not None else ("weight",),
                    parameters,
                    strict=True,
                )
            ],
        },
        "optimizer": {
            "type": "SGD",
            "learning_rate": optimizer.learning_rate,
            "weight_decay": optimizer.weight_decay,
        },
        "metadata": _metadata(metadata),
    }


def save_checkpoint(
    path: str | os.PathLike[str],
    model: Linear,
    optimizer: SGD,
    *,
    metadata: Mapping[str, Any] | None = None,
) -> None:
    """Atomically save model parameters, SGD configuration, and JSON metadata."""
    payload = _payload(model, optimizer, metadata)
    payload["sha256"] = hashlib.sha256(_canonical_json(payload)).hexdigest()
    encoded = _canonical_json(payload)
    if len(encoded) > _MAX_CHECKPOINT_BYTES:
        raise CheckpointError("checkpoint exceeds the 256 MiB safety limit")

    destination = Path(path)
    temporary_name: str | None = None
    try:
        with tempfile.NamedTemporaryFile(
            mode="wb",
            dir=destination.parent,
            prefix=f".{destination.name}.",
            suffix=".tmp",
            delete=False,
        ) as temporary:
            temporary_name = temporary.name
            temporary.write(encoded)
            temporary.flush()
            os.fsync(temporary.fileno())
        os.replace(temporary_name, destination)
    except OSError as error:
        if temporary_name is not None:
            try:
                os.unlink(temporary_name)
            except OSError:
                pass
        raise CheckpointError(f"could not write checkpoint: {error}") from error


def load_checkpoint(
    path: str | os.PathLike[str],
    model: Linear,
    optimizer: SGD,
) -> dict[str, Any]:
    """Validate a checkpoint completely, then atomically restore model weights.

    The model architecture, parameter order/shapes, and SGD hyperparameters
    must match the checkpoint. The returned metadata is a detached JSON value.
    """
    if not isinstance(model, Linear):
        raise TypeError("checkpoint currently supports Linear models")
    if not isinstance(optimizer, SGD):
        raise TypeError("checkpoint currently supports SGD optimizers")
    try:
        source = Path(path)
        size = source.stat().st_size
        if size > _MAX_CHECKPOINT_BYTES:
            raise CheckpointError("checkpoint exceeds the 256 MiB safety limit")
        raw = source.read_bytes()
    except OSError as error:
        raise CheckpointError(f"could not read checkpoint: {error}") from error

    try:
        document = json.loads(raw, object_pairs_hook=_reject_duplicate_keys)
    except (UnicodeDecodeError, json.JSONDecodeError) as error:
        raise CheckpointError("checkpoint is not valid UTF-8 JSON") from error
    if not isinstance(document, dict):
        raise CheckpointError("checkpoint root must be an object")
    checksum = document.pop("sha256", None)
    if not isinstance(checksum, str):
        raise CheckpointError("checkpoint checksum is missing")
    actual = hashlib.sha256(_canonical_json(document)).hexdigest()
    if not hmac.compare_digest(checksum, actual):
        raise CheckpointError("checkpoint checksum mismatch")
    if document.get("format") != _FORMAT or document.get("version") != _VERSION:
        raise CheckpointError("unsupported checkpoint format or version")

    expected = _payload(model, optimizer, {})
    saved_model = document.get("model")
    saved_optimizer = document.get("optimizer")
    if not isinstance(saved_model, dict) or not isinstance(saved_optimizer, dict):
        raise CheckpointError("checkpoint model or optimizer section is invalid")
    for key in ("type", "in_features", "out_features", "bias"):
        if saved_model.get(key) != expected["model"][key]:
            raise CheckpointError(f"checkpoint model configuration mismatch: {key}")
    if saved_optimizer != expected["optimizer"]:
        raise CheckpointError("checkpoint SGD configuration does not match optimizer")
    saved_parameters = saved_model.get("parameters")
    expected_parameters = expected["model"]["parameters"]
    if not isinstance(saved_parameters, list) or len(saved_parameters) != len(expected_parameters):
        raise CheckpointError("checkpoint parameter collection is invalid")

    restored: list[Tensor] = []
    for saved, current in zip(saved_parameters, expected_parameters, strict=True):
        if not isinstance(saved, dict) or saved.get("name") != current["name"]:
            raise CheckpointError("checkpoint parameter names or order do not match")
        if saved.get("shape") != current["shape"]:
            raise CheckpointError(f"checkpoint shape mismatch for {current['name']}")
        values = saved.get("values")
        if not isinstance(values, list) or len(values) != math.prod(current["shape"]):
            raise CheckpointError(f"checkpoint values are invalid for {current['name']}")
        try:
            restored.append(Tensor.from_data(values, current["shape"]))
        except (TypeError, ValueError) as error:
            raise CheckpointError(f"checkpoint values are invalid for {current['name']}") from error

    metadata = document.get("metadata")
    if not isinstance(metadata, dict):
        raise CheckpointError("checkpoint metadata must be an object")
    # All validation is complete before mutating any live parameter.
    for parameter, value in zip(model.parameters(), restored, strict=True):
        parameter.data = value
        parameter.zero_grad()
        parameter._prev = ()
        parameter._backward = lambda: None
    return json.loads(_canonical_json(metadata))
