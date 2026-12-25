import pytest

from quoravel_model import (
    DatasetError,
    Linear,
    SGD,
    Tensor,
    TensorAutogradError,
    TensorDataset,
    TensorValue,
    TrainingError,
    evaluate,
    mean_squared_error,
    train,
)


def make_regression_data() -> TensorDataset:
    return TensorDataset(
        Tensor.from_nested([[1.0], [2.0], [3.0], [4.0]]),
        Tensor.from_nested([[2.0], [4.0], [6.0], [8.0]]),
    )


def test_dataset_batches_keep_inputs_and_targets_aligned() -> None:
    dataset = make_regression_data()
    batches = list(dataset.batches(3))
    assert [batch.inputs.shape for batch in batches] == [(3, 1), (1, 1)]
    assert batches[0].inputs.data == (1.0, 2.0, 3.0)
    assert batches[0].targets.data == (2.0, 4.0, 6.0)
    assert batches[1].inputs.data == (4.0,)


def test_dataset_shuffle_is_seeded_and_drop_last_is_explicit() -> None:
    dataset = make_regression_data()
    first = [batch.inputs.data for batch in dataset.batches(2, shuffle=True, seed=17)]
    second = [batch.inputs.data for batch in dataset.batches(2, shuffle=True, seed=17)]
    other = [batch.inputs.data for batch in dataset.batches(2, shuffle=True, seed=18)]
    assert first == second
    assert first != other
    assert len(list(dataset.batches(3, drop_last=True))) == 1


def test_dataset_rejects_invalid_shapes_and_empty_data() -> None:
    with pytest.raises(DatasetError, match="rank-two"):
        TensorDataset(Tensor.ones((2,)), Tensor.ones((2,)))
    with pytest.raises(DatasetError, match="same number"):
        TensorDataset(Tensor.ones((2, 1)), Tensor.ones((3, 1)))
    with pytest.raises(DatasetError, match="at least one"):
        TensorDataset(Tensor.zeros((0, 1)), Tensor.zeros((0, 1)))


def test_dataset_batch_size_must_be_positive() -> None:
    with pytest.raises(DatasetError, match="batch_size"):
        make_regression_data().batches(0)


def test_tensor_value_subtraction_and_mean_gradients() -> None:
    values = TensorValue(Tensor.from_nested([[2.0, 4.0]]))
    targets = TensorValue(Tensor.from_nested([[1.0, 1.0]]))
    difference = values - targets
    loss = (difference * difference).mean()
    loss.backward()
    assert loss.data.data == pytest.approx((5.0,))
    assert values.grad.data == pytest.approx((1.0, 3.0))
    assert targets.grad.data == pytest.approx((-1.0, -3.0))


def test_mean_rejects_empty_tensor() -> None:
    with pytest.raises(TensorAutogradError, match="at least one"):
        TensorValue(Tensor.zeros((0,))).mean()


def test_training_loop_reduces_regression_loss_and_reports_work() -> None:
    dataset = make_regression_data()
    model = Linear(1, 1, weight=Tensor.zeros((1, 1)))
    optimizer = SGD(model.parameters(), learning_rate=0.05)
    initial_loss = evaluate(model, dataset)

    history = train(model, dataset, optimizer, epochs=80, batch_size=4, shuffle=False)

    assert history.final_loss < initial_loss * 0.01
    assert len(history.epoch_losses) == 80
    assert history.examples_seen == 320
    assert history.optimizer_steps == 80
    assert evaluate(model, dataset) < initial_loss * 0.01


def test_training_loop_uses_all_examples_in_partial_batches() -> None:
    dataset = make_regression_data()
    model = Linear(1, 1, weight=Tensor.zeros((1, 1)))
    optimizer = SGD(model.parameters(), learning_rate=0.01)
    history = train(model, dataset, optimizer, epochs=2, batch_size=3, shuffle=False)
    assert history.examples_seen == 8
    assert history.optimizer_steps == 4


def test_training_is_reproducible_with_same_seed() -> None:
    dataset = make_regression_data()
    first = Linear(1, 1, weight=Tensor.zeros((1, 1)))
    second = Linear(1, 1, weight=Tensor.zeros((1, 1)))
    first_history = train(
        first, dataset, SGD(first.parameters(), 0.01),
        epochs=4, batch_size=2, seed=123,
    )
    second_history = train(
        second, dataset, SGD(second.parameters(), 0.01),
        epochs=4, batch_size=2, seed=123,
    )
    assert first.weight.data == second.weight.data
    assert first_history == second_history


def test_evaluate_does_not_mutate_model_parameters() -> None:
    dataset = make_regression_data()
    model = Linear(1, 1, weight=Tensor.from_nested([[0.5]]))
    before = model.weight.data
    assert evaluate(model, dataset) >= 0.0
    assert model.weight.data == before


def test_mse_rejects_mismatched_shapes() -> None:
    with pytest.raises(TrainingError, match="does not match"):
        mean_squared_error(TensorValue(Tensor.ones((2, 1))), Tensor.ones((2, 2)))


def test_training_rejects_invalid_configuration() -> None:
    dataset = make_regression_data()
    model = Linear(1, 1)
    optimizer = SGD(model.parameters(), 0.01)
    with pytest.raises(TrainingError, match="epochs"):
        train(model, dataset, optimizer, epochs=0, batch_size=2)
    with pytest.raises(TrainingError, match="batch_size"):
        train(model, dataset, optimizer, epochs=1, batch_size=0)
