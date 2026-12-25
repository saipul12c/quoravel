import json

import pytest

from quoravel_model import (
    CheckpointError,
    Linear,
    SGD,
    Tensor,
    load_checkpoint,
    save_checkpoint,
)


def make_model(weight: float = 0.25, bias: float = -0.5) -> tuple[Linear, SGD]:
    model = Linear(
        1,
        1,
        weight=Tensor.from_nested([[weight]]),
        bias_value=Tensor.from_nested([bias]),
    )
    return model, SGD(model.parameters(), learning_rate=0.05, weight_decay=0.01)


def test_checkpoint_round_trip_restores_weights_and_metadata(tmp_path) -> None:
    source, source_optimizer = make_model(2.5, 3.5)
    path = tmp_path / "model.qvc"
    save_checkpoint(path, source, source_optimizer, metadata={"epoch": 12, "best_loss": 0.125})

    restored, restored_optimizer = make_model()
    metadata = load_checkpoint(path, restored, restored_optimizer)

    assert restored.weight.data.data == pytest.approx((2.5,))
    assert restored.bias is not None
    assert restored.bias.data.data == pytest.approx((3.5,))
    assert metadata == {"epoch": 12, "best_loss": 0.125}


def test_checkpoint_restores_training_state_for_continued_sgd(tmp_path) -> None:
    original, optimizer = make_model(1.25, 0.75)
    path = tmp_path / "resume.qvc"
    save_checkpoint(path, original, optimizer, metadata={"epoch": 4})

    resumed, resumed_optimizer = make_model()
    load_checkpoint(path, resumed, resumed_optimizer)

    for model, current_optimizer in ((original, optimizer), (resumed, resumed_optimizer)):
        model.weight.grad = Tensor.ones((1, 1))
        assert model.bias is not None
        model.bias.grad = Tensor.ones((1,))
        current_optimizer.step()

    assert resumed.weight.data == original.weight.data
    assert resumed.bias is not None and original.bias is not None
    assert resumed.bias.data == original.bias.data


def test_checkpoint_rejects_corruption_without_mutating_model(tmp_path) -> None:
    source, optimizer = make_model(9.0, 8.0)
    path = tmp_path / "corrupt.qvc"
    save_checkpoint(path, source, optimizer)
    document = json.loads(path.read_text(encoding="utf-8"))
    document["model"]["parameters"][0]["values"][0] = 123.0
    path.write_text(json.dumps(document), encoding="utf-8")

    target, target_optimizer = make_model(1.0, 2.0)
    before = tuple(parameter.data for parameter in target.parameters())
    with pytest.raises(CheckpointError, match="checksum"):
        load_checkpoint(path, target, target_optimizer)
    assert tuple(parameter.data for parameter in target.parameters()) == before


def test_checkpoint_rejects_architecture_and_optimizer_mismatch(tmp_path) -> None:
    source, optimizer = make_model()
    path = tmp_path / "model.qvc"
    save_checkpoint(path, source, optimizer)

    other_model = Linear(2, 1)
    other_optimizer = SGD(other_model.parameters(), learning_rate=0.05, weight_decay=0.01)
    with pytest.raises(CheckpointError, match="in_features"):
        load_checkpoint(path, other_model, other_optimizer)

    target, wrong_optimizer = make_model()
    wrong_optimizer.learning_rate = 0.1
    with pytest.raises(CheckpointError, match="SGD configuration"):
        load_checkpoint(path, target, wrong_optimizer)


def test_checkpoint_rejects_non_finite_metadata_and_duplicate_json_keys(tmp_path) -> None:
    model, optimizer = make_model()
    path = tmp_path / "model.qvc"
    with pytest.raises(CheckpointError, match="JSON values"):
        save_checkpoint(path, model, optimizer, metadata={"loss": float("nan")})

    path.write_text('{"format":"x","format":"y"}', encoding="utf-8")
    with pytest.raises(CheckpointError, match="duplicate key"):
        load_checkpoint(path, model, optimizer)


def test_checkpoint_requires_optimizer_to_own_model_parameters(tmp_path) -> None:
    model, _ = make_model()
    unrelated = Linear(1, 1)
    optimizer = SGD(unrelated.parameters(), learning_rate=0.05)
    with pytest.raises(CheckpointError, match="match model parameters"):
        save_checkpoint(tmp_path / "invalid.qvc", model, optimizer)
