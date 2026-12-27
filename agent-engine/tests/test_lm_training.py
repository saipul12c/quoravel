import pytest

from quoravel_model import (
    SGD,
    JSONLTokenDataset,
    LanguageModelTrainingError,
    LanguageModelTrainingState,
    TransformerLanguageModel,
    evaluate_language_model,
    load_checkpoint,
    save_checkpoint,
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
    assert history.state.next_epoch == 2
    assert history.state.tokens_seen == 18


def test_language_model_evaluation_does_not_mutate_weights() -> None:
    model = make_model()
    before = tuple(parameter.data for parameter in model.parameters())
    loss = evaluate_language_model(model, [[1, 2, 3], [4, 5]], block_size=4, pad_id=0)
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
        evaluate_language_model(model, [[1, 2]], block_size=4, pad_id=1)


def test_language_model_training_resumes_exactly_from_checkpoint(tmp_path) -> None:
    sequences = [[1, 2, 3, 4, 5], [1, 2, 3, 4], [6, 7, 8], [9, 10, 11]]
    uninterrupted = make_model()
    uninterrupted_optimizer = SGD(uninterrupted.parameters(), 0.01)
    full_history = train_language_model(
        uninterrupted, sequences, uninterrupted_optimizer,
        epochs=4, batch_size=2, block_size=4, pad_id=0, seed=19,
    )

    first_leg = make_model()
    first_optimizer = SGD(first_leg.parameters(), 0.01)
    first_history = train_language_model(
        first_leg, sequences, first_optimizer,
        epochs=2, batch_size=2, block_size=4, pad_id=0, seed=19,
    )
    checkpoint = tmp_path / "resume.qvc"
    save_checkpoint(
        checkpoint, first_leg, first_optimizer,
        metadata={"training_state": first_history.state.to_dict()},
    )

    resumed = make_model()
    resumed_optimizer = SGD(resumed.parameters(), 0.01)
    metadata = load_checkpoint(checkpoint, resumed, resumed_optimizer)
    restored_state = LanguageModelTrainingState.from_dict(metadata["training_state"])
    resumed_history = train_language_model(
        resumed, sequences, resumed_optimizer,
        epochs=2, batch_size=2, block_size=4, pad_id=0, seed=19,
        state=restored_state,
    )

    assert resumed_history.epoch_losses == pytest.approx(full_history.epoch_losses)
    assert resumed_history.tokens_seen == full_history.tokens_seen
    assert resumed_history.optimizer_steps == full_history.optimizer_steps
    assert [item.data for item in resumed.parameters()] == [
        item.data for item in uninterrupted.parameters()
    ]


def test_training_state_rejects_dataset_or_configuration_mismatch() -> None:
    model = make_model()
    optimizer = SGD(model.parameters(), 0.01)
    history = train_language_model(
        model, [[1, 2, 3]], optimizer, epochs=1,
        batch_size=1, block_size=4, pad_id=0, seed=3,
    )
    with pytest.raises(LanguageModelTrainingError, match="dataset or training configuration"):
        train_language_model(
            model, [[1, 2, 4]], optimizer, epochs=1,
            batch_size=1, block_size=4, pad_id=0, seed=3, state=history.state,
        )
    with pytest.raises(LanguageModelTrainingError, match="epoch cursor"):
        LanguageModelTrainingState.from_dict({**history.state.to_dict(), "next_epoch": 4})


def test_training_state_round_trip_rejects_malformed_values() -> None:
    model = make_model()
    optimizer = SGD(model.parameters(), 0.01)
    history = train_language_model(
        model, [[1, 2, 3]], optimizer, epochs=1,
        batch_size=1, block_size=4, pad_id=0,
    )
    assert LanguageModelTrainingState.from_dict(history.state.to_dict()) == history.state
    malformed = history.state.to_dict()
    malformed["shuffle"] = 1
    with pytest.raises(LanguageModelTrainingError, match="shuffle"):
        LanguageModelTrainingState.from_dict(malformed)


def test_language_model_training_accepts_global_gradient_clipping() -> None:
    model = make_model()
    optimizer = SGD(model.parameters(), 0.01)
    history = train_language_model(
        model, [[1, 2, 3, 4], [5, 6, 7, 8]], optimizer, epochs=2,
        batch_size=1, block_size=4, pad_id=0, max_grad_norm=0.25,
    )
    assert len(history.epoch_losses) == 2


def test_language_model_training_rejects_invalid_gradient_clip_limit() -> None:
    model = make_model()
    with pytest.raises(LanguageModelTrainingError, match="max_grad_norm"):
        train_language_model(
            model, [[1, 2, 3]], SGD(model.parameters(), 0.01), epochs=1,
            batch_size=1, block_size=4, pad_id=0, max_grad_norm=0.0,
        )



def test_validation_metrics_are_recorded_and_resume_exactly(tmp_path) -> None:
    training = [[1, 2, 3, 4], [5, 6, 7, 8]]
    validation = [[9, 10, 11], [12, 13, 14]]
    full = make_model()
    full_optimizer = SGD(full.parameters(), 0.01)
    full_history = train_language_model(
        full, training, full_optimizer, epochs=4, batch_size=1,
        block_size=4, pad_id=0, seed=31, validation_sequences=validation,
    )
    partial = make_model()
    partial_optimizer = SGD(partial.parameters(), 0.01)
    partial_history = train_language_model(
        partial, training, partial_optimizer, epochs=2, batch_size=1,
        block_size=4, pad_id=0, seed=31, validation_sequences=validation,
    )
    checkpoint = tmp_path / "validation-resume.qvc"
    save_checkpoint(checkpoint, partial, partial_optimizer,
                    metadata={"training_state": partial_history.state.to_dict()})
    resumed = make_model()
    resumed_optimizer = SGD(resumed.parameters(), 0.01)
    metadata = load_checkpoint(checkpoint, resumed, resumed_optimizer)
    state = LanguageModelTrainingState.from_dict(metadata["training_state"])
    resumed_history = train_language_model(
        resumed, training, resumed_optimizer, epochs=2, batch_size=1,
        block_size=4, pad_id=0, seed=31, validation_sequences=validation, state=state,
    )
    assert resumed_history.validation_losses == pytest.approx(full_history.validation_losses)
    assert resumed_history.epoch_losses == pytest.approx(full_history.epoch_losses)
    assert [p.data for p in resumed.parameters()] == [p.data for p in full.parameters()]


def test_validation_data_must_be_distinct_and_match_resume_state() -> None:
    model = make_model()
    optimizer = SGD(model.parameters(), 0.01)
    with pytest.raises(LanguageModelTrainingError, match="must not be identical"):
        train_language_model(
            model, [[1, 2, 3]], optimizer, epochs=1, batch_size=1,
            block_size=4, pad_id=0, validation_sequences=[[1, 2, 3]],
        )
    history = train_language_model(
        model, [[1, 2, 3]], optimizer, epochs=1, batch_size=1,
        block_size=4, pad_id=0, validation_sequences=[[4, 5, 6]],
    )
    with pytest.raises(LanguageModelTrainingError, match="dataset or training configuration"):
        train_language_model(
            model, [[1, 2, 3]], optimizer, epochs=1, batch_size=1,
            block_size=4, pad_id=0, validation_sequences=[[4, 5, 7]], state=history.state,
        )



def test_learning_rate_schedules_are_deterministic() -> None:
    from quoravel_model.lm_training import _scheduled_learning_rate

    assert [_scheduled_learning_rate("linear", 1.0, 0.1, 3, epoch)
            for epoch in range(3)] == pytest.approx([1.0, 0.55, 0.1])
    assert [_scheduled_learning_rate("cosine", 1.0, 0.0, 3, epoch)
            for epoch in range(3)] == pytest.approx([1.0, 0.5, 0.0])
    assert _scheduled_learning_rate("constant", 0.5, 0.0, None, 99) == 0.5


def test_scheduled_training_resumes_exactly_from_checkpoint(tmp_path) -> None:
    from quoravel_model.lm_training import _scheduled_learning_rate

    sequences = [[1, 2, 3, 4], [5, 6, 7, 8]]
    kwargs = dict(
        batch_size=1, block_size=4, pad_id=0, seed=17,
        learning_rate_schedule="cosine", min_learning_rate=0.001,
        schedule_total_epochs=4,
    )
    full = make_model()
    full_optimizer = SGD(full.parameters(), 0.01)
    full_history = train_language_model(full, sequences, full_optimizer, epochs=4, **kwargs)
    partial = make_model()
    partial_optimizer = SGD(partial.parameters(), 0.01)
    partial_history = train_language_model(
        partial, sequences, partial_optimizer, epochs=2, **kwargs,
    )
    checkpoint = tmp_path / "scheduled-resume.qvc"
    save_checkpoint(
        checkpoint, partial, partial_optimizer,
        metadata={"training_state": partial_history.state.to_dict()},
    )
    resumed = make_model()
    resumed_optimizer = SGD(
        resumed.parameters(),
        _scheduled_learning_rate("cosine", 0.01, 0.001, 4, 1),
    )
    metadata = load_checkpoint(checkpoint, resumed, resumed_optimizer)
    state = LanguageModelTrainingState.from_dict(metadata["training_state"])
    resumed_history = train_language_model(
        resumed, sequences, resumed_optimizer, epochs=2, state=state, **kwargs,
    )
    assert resumed_history.epoch_losses == pytest.approx(full_history.epoch_losses)
    assert resumed_optimizer.learning_rate == pytest.approx(full_optimizer.learning_rate)
    assert [p.data for p in resumed.parameters()] == [p.data for p in full.parameters()]


def test_schedule_configuration_and_bounds_are_validated() -> None:
    model = make_model()
    with pytest.raises(LanguageModelTrainingError, match="schedule_total_epochs"):
        train_language_model(
            model, [[1, 2, 3]], SGD(model.parameters(), 0.01), epochs=1,
            batch_size=1, block_size=4, pad_id=0, learning_rate_schedule="linear",
        )
    with pytest.raises(LanguageModelTrainingError, match="initial learning rate"):
        train_language_model(
            model, [[1, 2, 3]], SGD(model.parameters(), 0.01), epochs=1,
            batch_size=1, block_size=4, pad_id=0,
            learning_rate_schedule="linear", min_learning_rate=0.02,
            schedule_total_epochs=3,
        )



def test_streaming_training_matches_in_memory_without_shuffle(tmp_path) -> None:
    sequences = [[1, 2, 3, 4, 5], [1, 2, 3, 4], [6, 7, 8]]
    path = tmp_path / "train.jsonl"
    path.write_text("".join(f"{sequence!r}".replace("'", '"') + "\n" for sequence in sequences),
                    encoding="utf-8")
    stream = JSONLTokenDataset(path, vocab_size=16)
    in_memory = make_model()
    stream_model = make_model()
    memory_history = train_language_model(
        in_memory, sequences, SGD(in_memory.parameters(), 0.01),
        epochs=2, batch_size=2, block_size=4, pad_id=0, shuffle=False,
    )
    stream_history = train_language_model(
        stream_model, stream, SGD(stream_model.parameters(), 0.01),
        epochs=2, batch_size=2, block_size=4, pad_id=0, shuffle=False,
    )
    assert stream_history.epoch_losses == pytest.approx(memory_history.epoch_losses)
    assert stream_history.tokens_seen == memory_history.tokens_seen
    assert stream_history.optimizer_steps == memory_history.optimizer_steps
    assert [p.data for p in stream_model.parameters()] == [
        p.data for p in in_memory.parameters()
    ]


def test_streaming_training_supports_bounded_deterministic_shuffle_and_resume(tmp_path) -> None:
    sequences = [[1, 2, 3, 4], [5, 6, 7, 8], [9, 10, 11], [12, 13, 14]]
    path = tmp_path / "shuffle.jsonl"
    path.write_text("".join(str(sequence).replace(" ", "") + "\n" for sequence in sequences),
                    encoding="utf-8")
    dataset = JSONLTokenDataset(path, vocab_size=16)
    kwargs = dict(
        batch_size=1, block_size=4, pad_id=0, seed=29, shuffle=True,
        shuffle_buffer_size=2,
    )
    full = make_model()
    full_history = train_language_model(
        full, dataset, SGD(full.parameters(), 0.01), epochs=3, **kwargs,
    )
    partial = make_model()
    partial_optimizer = SGD(partial.parameters(), 0.01)
    partial_history = train_language_model(
        partial, dataset, partial_optimizer, epochs=1, **kwargs,
    )
    checkpoint = tmp_path / "stream-resume.qvc"
    save_checkpoint(
        checkpoint, partial, partial_optimizer,
        metadata={"training_state": partial_history.state.to_dict()},
    )
    resumed = make_model()
    resumed_optimizer = SGD(resumed.parameters(), 0.01)
    metadata = load_checkpoint(checkpoint, resumed, resumed_optimizer)
    state = LanguageModelTrainingState.from_dict(metadata["training_state"])
    assert state.shuffle_buffer_size == 2
    resumed_history = train_language_model(
        resumed, dataset, resumed_optimizer, epochs=2, state=state, **kwargs,
    )
    assert resumed_history.epoch_losses == pytest.approx(full_history.epoch_losses)
    assert [p.data for p in resumed.parameters()] == [p.data for p in full.parameters()]


def test_streaming_evaluation_and_validation_dataset(tmp_path) -> None:
    train_path = tmp_path / "train.jsonl"
    valid_path = tmp_path / "valid.jsonl"
    train_path.write_text("[1,2,3,4]\n[5,6,7]\n", encoding="utf-8")
    valid_path.write_text("[8,9,10]\n[11,12,13]\n", encoding="utf-8")
    train_stream = JSONLTokenDataset(train_path, vocab_size=16)
    valid_stream = JSONLTokenDataset(valid_path, vocab_size=16)
    model = make_model()
    evaluation = evaluate_language_model(
        model, valid_stream, block_size=4, pad_id=0,
    )
    history = train_language_model(
        model, train_stream, SGD(model.parameters(), 0.01), epochs=2,
        batch_size=1, block_size=4, pad_id=0, shuffle=False,
        validation_sequences=valid_stream,
    )
    assert evaluation > 0
    assert len(history.validation_losses) == 2
    assert all(value > 0 for value in history.validation_losses)


def test_streaming_training_rejects_vocabulary_mismatch(tmp_path) -> None:
    path = tmp_path / "wrong-vocab.jsonl"
    path.write_text("[1,2,3]\n", encoding="utf-8")
    dataset = JSONLTokenDataset(path, vocab_size=15)
    model = make_model()
    with pytest.raises(LanguageModelTrainingError, match="vocab_size"):
        train_language_model(
            model, dataset, SGD(model.parameters(), 0.01), epochs=1,
            batch_size=1, block_size=4, pad_id=0,
        )
