import json
import os

import pytest

from quoravel_model import (
    SGD,
    ArtifactError,
    BPETokenizer,
    ByteTokenizer,
    ModelRegistry,
    TransformerLanguageModel,
    load_model_artifact,
    save_model_artifact,
)


def make_model(tokenizer=None):
    tokenizer = tokenizer or ByteTokenizer()
    pad_id = tokenizer.special_token_ids["<|qv_pad|>"]
    model = TransformerLanguageModel(
        tokenizer.vocab_size, 4, 2, 1, 8, 8, padding_idx=pad_id, seed=7
    )
    optimizer = SGD(model.parameters(), learning_rate=0.01)
    return model, tokenizer, optimizer


@pytest.mark.parametrize(
    "tokenizer_factory",
    [ByteTokenizer, lambda: BPETokenizer.train(["abc abc"] * 3, vocab_size=270)],
)
def test_artifact_round_trip_reconstructs_native_model(tmp_path, tokenizer_factory):
    tokenizer = tokenizer_factory()
    model, tokenizer, optimizer = make_model(tokenizer)
    destination = tmp_path / "portable-model"
    save_model_artifact(destination, model, tokenizer, optimizer, metadata={"epoch": 3})

    loaded = load_model_artifact(destination)
    assert type(loaded.tokenizer) is type(tokenizer)
    assert loaded.metadata == {"epoch": 3}
    assert loaded.model.vocab_size == tokenizer.vocab_size
    assert loaded.model([[1, 2, 3]]).data == model([[1, 2, 3]]).data


def test_artifact_detects_modified_tokenizer_and_checkpoint(tmp_path):
    model, tokenizer, optimizer = make_model()
    destination = tmp_path / "artifact"
    save_model_artifact(destination, model, tokenizer, optimizer)
    tokenizer_file = destination / "tokenizer.json"
    tokenizer_file.write_text(tokenizer_file.read_text() + " ", encoding="utf-8")
    with pytest.raises(ArtifactError, match="size mismatch|checksum mismatch"):
        load_model_artifact(destination)


def test_artifact_rejects_unexpected_files(tmp_path):
    model, tokenizer, optimizer = make_model()
    destination = tmp_path / "artifact"
    save_model_artifact(destination, model, tokenizer, optimizer)
    (destination / "unexpected.txt").write_text("no", encoding="utf-8")
    with pytest.raises(ArtifactError, match="unexpected entries"):
        load_model_artifact(destination)


def test_artifact_is_immutable_and_registry_validates_ids(tmp_path):
    model, tokenizer, optimizer = make_model()
    registry = ModelRegistry(tmp_path / "registry")
    path = registry.register(
        "quoravel-small", model, tokenizer, optimizer, metadata={"purpose": "experiment"}
    )
    assert path.name == "quoravel-small"
    assert registry.list_models() == ("quoravel-small",)
    assert registry.search("small") == ("quoravel-small",)
    assert registry.search("experiment") == ("quoravel-small",)
    assert registry.load("quoravel-small").model.vocab_size == tokenizer.vocab_size
    with pytest.raises(ArtifactError, match="already exists"):
        registry.register("quoravel-small", model, tokenizer, optimizer)
    for invalid in ("../escape", "a/b", "", ".", "a" * 129):
        with pytest.raises(ArtifactError, match="model ID"):
            registry.load(invalid)


@pytest.mark.skipif(
    os.name == "nt",
    reason="directory symlink creation requires elevated Windows privileges",
)
def test_registry_ignores_symlinked_model_directories(tmp_path):
    model, tokenizer, optimizer = make_model()
    registry = ModelRegistry(tmp_path / "registry")
    target = tmp_path / "outside"
    save_model_artifact(target, model, tokenizer, optimizer)
    (registry.root / "linked").symlink_to(target, target_is_directory=True)
    assert registry.list_models() == ()
    with pytest.raises(ArtifactError, match="symlink"):
        registry.load("linked")


def test_artifact_rejects_manifest_tampering(tmp_path):
    model, tokenizer, optimizer = make_model()
    destination = tmp_path / "artifact"
    save_model_artifact(destination, model, tokenizer, optimizer)
    manifest_path = destination / "manifest.json"
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    manifest["model"]["model_dim"] = 99
    manifest_path.write_text(json.dumps(manifest), encoding="utf-8")
    with pytest.raises(ArtifactError, match="manifest model configuration"):
        load_model_artifact(destination)


def test_native_provider_can_load_registry_artifact(tmp_path):
    from qae import NativeModelProvider

    model, tokenizer, optimizer = make_model()
    destination = tmp_path / "artifact"
    save_model_artifact(destination, model, tokenizer, optimizer)
    provider = NativeModelProvider.from_artifact(str(destination), max_new_tokens=2)
    assert provider.model.vocab_size == tokenizer.vocab_size
