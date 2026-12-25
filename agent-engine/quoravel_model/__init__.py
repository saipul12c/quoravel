"""Quoravel-owned model primitives and reference CPU engines."""

from .attention import AttentionError, MultiHeadSelfAttention
from .autograd import AutogradError, Value
from .batching import prepare_batch
from .bpe import BPETokenizer
from .checkpoint import CheckpointError, load_checkpoint, save_checkpoint
from .dataset import BatchIterator, DatasetError, TensorBatch, TensorDataset
from .language_model import (
    CausalLMBatch,
    LanguageModelError,
    SinusoidalPositionalEncoding,
    TokenEmbedding,
    make_causal_lm_batch,
    masked_cross_entropy,
)
from .nn import LayerError, Linear, ReLU, Sequential
from .optim import SGD, OptimizerError, Parameter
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
    "AttentionError", "AutogradError", "BatchIterator", "BPETokenizer",
    "ByteTokenizer", "CausalLMBatch", "CheckpointError", "DatasetError",
    "LanguageModelError", "LayerError", "LayerNorm", "Linear",
    "MultiHeadSelfAttention", "OptimizerError", "Parameter", "ReLU", "SGD",
    "Sequential", "SinusoidalPositionalEncoding", "Tensor",
    "TensorAutogradError", "TensorBatch", "TensorDataset", "TensorError",
    "TensorValue", "TokenEmbedding", "TokenizerError", "TrainingError",
    "TrainingHistory", "TransformerDecoderBlock", "TransformerError",
    "TransformerLanguageModel", "Value", "evaluate", "load_checkpoint",
    "make_causal_lm_batch", "masked_cross_entropy", "mean_squared_error",
    "prepare_batch", "save_checkpoint", "train",
]
