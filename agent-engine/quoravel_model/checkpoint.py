"""Versioned, integrity-checked JSON checkpoints for Quoravel models."""
import hashlib
import hmac
import json
import math
import os
import tempfile
from collections.abc import Mapping
from pathlib import Path
from typing import Any

from .nn import Linear, Sequential
from .optim import SGD
from .tensor import Tensor
from .transformer import TransformerLanguageModel

_FORMAT = "quoravel-model-checkpoint"
_VERSION = 1
_MAX_CHECKPOINT_BYTES = 256 * 1024 * 1024


class CheckpointError(ValueError):
    """Raised when a checkpoint cannot be safely saved or restored."""


def _canonical_json(value: object) -> bytes:
    try:
        return json.dumps(
            value, ensure_ascii=False, allow_nan=False, sort_keys=True, separators=(",", ":")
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


def _model_parameters(
    model: Linear | Sequential | TransformerLanguageModel,
) -> tuple[tuple[str, Any], ...]:
    if isinstance(model, Linear):
        names = ("weight", "bias") if model.bias is not None else ("weight",)
        return tuple(zip(names, model.parameters(), strict=True))
    if isinstance(model, Sequential):
        named: list[tuple[str, Any]] = []
        for index, layer in enumerate(model.layers):
            if isinstance(layer, Linear):
                names = ("weight", "bias") if layer.bias is not None else ("weight",)
                named.extend(
                    (f"layers.{index}.{name}", parameter)
                    for name, parameter in zip(names, layer.parameters(), strict=True)
                )
        return tuple(named)
    if isinstance(model, TransformerLanguageModel):
        return tuple(
            (f"parameter.{index}", parameter)
            for index, parameter in enumerate(model.parameters())
        )
    raise TypeError("checkpoint supports Linear, Sequential, and TransformerLanguageModel")


def _model_config(
    model: Linear | Sequential | TransformerLanguageModel,
) -> dict[str, Any]:
    if isinstance(model, Linear):
        return {
            "type": "Linear",
            "in_features": model.in_features,
            "out_features": model.out_features,
            "bias": model.bias is not None,
        }
    if isinstance(model, Sequential):
        layers = []
        for layer in model.layers:
            if isinstance(layer, Linear):
                layers.append({
                    "type": "Linear",
                    "in_features": layer.in_features,
                    "out_features": layer.out_features,
                    "bias": layer.bias is not None,
                })
            else:
                layers.append({"type": "ReLU"})
        return {"type": "Sequential", "layers": layers}
    if isinstance(model, TransformerLanguageModel):
        return {
            "type": "TransformerLanguageModel",
            "vocab_size": model.vocab_size,
            "model_dim": model.model_dim,
            "num_heads": model.num_heads,
            "num_layers": model.num_layers,
            "feed_forward_dim": model.feed_forward_dim,
            "max_length": model.max_length,
            "padding_idx": model.padding_idx,
        }
    raise TypeError("checkpoint supports Linear, Sequential, and TransformerLanguageModel")


def _payload(
    model: Linear | Sequential | TransformerLanguageModel,
    optimizer: SGD,
    metadata: Mapping[str, Any] | None,
) -> dict[str, Any]:
    if not isinstance(optimizer, SGD):
        raise TypeError("checkpoint currently supports SGD optimizers")
    parameters = _model_parameters(model)
    if tuple(optimizer.parameters) != model.parameters():
        raise CheckpointError("optimizer parameters must match model parameters in stable order")
    model_data = _model_config(model)
    model_data["parameters"] = [
        {"name": name, "shape": list(parameter.data.shape), "values": list(parameter.data.data)}
        for name, parameter in parameters
    ]
    return {
        "format": _FORMAT,
        "version": _VERSION,
        "model": model_data,
        "optimizer": {
            "type": "SGD",
            "learning_rate": optimizer.learning_rate,
            "weight_decay": optimizer.weight_decay,
        },
        "metadata": _metadata(metadata),
    }


def save_checkpoint(
    path: str | os.PathLike[str],
    model: Linear | Sequential | TransformerLanguageModel,
    optimizer: SGD,
    *,
    metadata: Mapping[str, Any] | None = None,
) -> None:
    """Atomically save a supported model, SGD config, and JSON metadata."""
    payload = _payload(model, optimizer, metadata)
    payload["sha256"] = hashlib.sha256(_canonical_json(payload)).hexdigest()
    encoded = _canonical_json(payload)
    if len(encoded) > _MAX_CHECKPOINT_BYTES:
        raise CheckpointError("checkpoint exceeds the 256 MiB safety limit")

    destination = Path(path)
    temporary_name: str | None = None
    try:
        with tempfile.NamedTemporaryFile(
            mode="wb", dir=destination.parent, prefix=f".{destination.name}.",
            suffix=".tmp", delete=False,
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
    model: Linear | Sequential | TransformerLanguageModel,
    optimizer: SGD,
) -> dict[str, Any]:
    """Validate the complete checkpoint before restoring any live parameter."""
    if not isinstance(model, (Linear, Sequential, TransformerLanguageModel)):
        raise TypeError(
            "checkpoint supports Linear, Sequential, and TransformerLanguageModel"
        )
    if not isinstance(optimizer, SGD):
        raise TypeError("checkpoint currently supports SGD optimizers")
    try:
        source = Path(path)
        with source.open("rb") as checkpoint_file:
            raw = checkpoint_file.read(_MAX_CHECKPOINT_BYTES + 1)
        if len(raw) > _MAX_CHECKPOINT_BYTES:
            raise CheckpointError("checkpoint exceeds the 256 MiB safety limit")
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
    version = document.get("version")
    if (
        document.get("format") != _FORMAT
        or isinstance(version, bool)
        or not isinstance(version, int)
        or version != _VERSION
    ):
        raise CheckpointError("unsupported checkpoint format or version")

    expected = _payload(model, optimizer, {})
    saved_model = document.get("model")
    saved_optimizer = document.get("optimizer")
    if not isinstance(saved_model, dict) or not isinstance(saved_optimizer, dict):
        raise CheckpointError("checkpoint model or optimizer section is invalid")
    expected_model = expected["model"]
    saved_config = {key: value for key, value in saved_model.items() if key != "parameters"}
    expected_config = {key: value for key, value in expected_model.items() if key != "parameters"}
    if saved_config != expected_config:
        raise CheckpointError("checkpoint model architecture does not match target model")
    if saved_optimizer != expected["optimizer"]:
        raise CheckpointError("checkpoint SGD configuration does not match optimizer")

    saved_parameters = saved_model.get("parameters")
    expected_parameters = expected_model["parameters"]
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
    for (_, parameter), value in zip(_model_parameters(model), restored, strict=True):
        parameter.data = value
        parameter.zero_grad()
        parameter._prev = ()
        parameter._backward = lambda: None
    return json.loads(_canonical_json(metadata))
