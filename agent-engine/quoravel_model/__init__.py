"""Quoravel-owned model primitives and reference CPU engines."""

from .artifact import (
    ArtifactError,
    LoadedModelArtifact,
    ModelRegistry,
    load_model_artifact,
    save_model_artifact,
)
from .attention import AttentionError, MultiHeadSelfAttention
from .autograd import AutogradError, Value
from .batching import prepare_batch
from .bpe import BPETokenizer
from .checkpoint import CheckpointError, load_checkpoint, save_checkpoint
from .dataset import BatchIterator, DatasetError, JSONLTokenDataset, TensorBatch, TensorDataset
from .generation import (
    ContinuousBatchGenerator,
    GenerationError,
    generate,
    generate_batch,
    generate_tokens,
)
from .language_model import (
    CausalLMBatch,
    LanguageModelError,
    SinusoidalPositionalEncoding,
    TokenEmbedding,
    make_causal_lm_batch,
    masked_cross_entropy,
)
from .lm_training import (
    LanguageModelTrainingError,
    LanguageModelTrainingHistory,
    LanguageModelTrainingState,
    evaluate_language_model,
    train_language_model,
)
from .nn import LayerError, Linear, ReLU, Sequential
from .optim import SGD, OptimizerError, Parameter, clip_grad_norm_
from .tensor import Tensor, TensorError
from .tensor_autograd import TensorAutogradError, TensorValue
from .tokenizer import ByteTokenizer, TokenizerError
from .training import TrainingError, TrainingHistory, evaluate, mean_squared_error, train
from .transformer import (
    LayerNorm,
    TransformerDecoderBlock,
    TransformerError,
    TransformerLanguageModel,
)

__all__ = [
    "ArtifactError", "AttentionError", "AutogradError", "BatchIterator",
    "BPETokenizer", "ByteTokenizer", "CausalLMBatch", "CheckpointError",
    "clip_grad_norm_", "ContinuousBatchGenerator", "generate_batch",
    "DatasetError", "JSONLTokenDataset", "GenerationError", "generate_tokens", "LanguageModelError",
    "LanguageModelTrainingError", "LanguageModelTrainingHistory",
    "LanguageModelTrainingState", "LayerError",
    "LayerNorm", "Linear", "LoadedModelArtifact", "ModelRegistry",
    "MultiHeadSelfAttention", "OptimizerError", "Parameter", "ReLU", "SGD",
    "Sequential", "SinusoidalPositionalEncoding", "Tensor", "TensorAutogradError",
    "TensorBatch", "TensorDataset", "TensorError", "TensorValue", "TokenEmbedding",
    "TokenizerError", "TrainingError", "TrainingHistory", "TransformerDecoderBlock",
    "TransformerError", "TransformerLanguageModel", "Value", "evaluate",
    "evaluate_language_model", "generate", "load_checkpoint", "load_model_artifact",
    "make_causal_lm_batch", "masked_cross_entropy", "mean_squared_error",
    "prepare_batch", "save_checkpoint", "save_model_artifact", "train",
    "train_language_model",
]
