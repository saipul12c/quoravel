import pytest

from quoravel_model import (
    SGD,
    LanguageModelTrainingError,
    TransformerLanguageModel,
    evaluate_language_model,
    train_language_model,
)


def make_model() -> TransformerLanguageModel:
    return TransformerLanguageModel(
        vocab_size=16, model_dim=4, num_heads=2, num_layers=1,
        feed_forward_dim=8, max_length=4, padding_idx=0, seed=5,
    )


def test_language_model_training_runs_and_reports_token_work() -> None:
    model = make_model()
    optimizer = SGD(model.parameters(), learning_rate=0.01)
    sequences = [[1, 2, 3, 4, 5], [1, 2, 3, 4], [6, 7, 8]]
    history = train_language_model(
        model, sequences, optimizer, epochs=2, batch_size=2,
        block_size=4, pad_id=0, shuffle=False,
    )
    assert len(history.epoch_losses) == 2
    assert all(value > 0 for value in history.epoch_losses)
    assert history.tokens_seen == 18
    assert history.optimizer_steps == 4


def test_language_model_evaluation_does_not_mutate_weights() -> None:
    model = make_model()
    before = tuple(parameter.data for parameter in model.parameters())
    loss = evaluate_language_model(
        model, [[1, 2, 3], [4, 5]], block_size=4, pad_id=0
    )
    assert loss > 0
    assert tuple(parameter.data for parameter in model.parameters()) == before


def test_language_model_training_rejects_bad_data_and_optimizer() -> None:
    model = make_model()
    optimizer = SGD(model.parameters(), 0.01)
    with pytest.raises(LanguageModelTrainingError, match="vocabulary"):
        train_language_model(
            model, [[1, 2, 99]], optimizer, epochs=1, batch_size=1,
            block_size=4, pad_id=0,
        )
    with pytest.raises(LanguageModelTrainingError, match="padding_idx"):
        evaluate_language_model(
            model, [[1, 2]], block_size=4, pad_id=1
        )
