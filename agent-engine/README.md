# Quoravel Agent Engine (QAE)

Local-first Python foundation for autonomous agents. QAE lives in the separate
`agent-engine/` subproject, with its own packaging and Python CI workflow. The
TypeScript workspace remains independently installable; QAE integration is exposed
through the HTTP adapter and the `@quoravel/ai-core` provider.

## Requirements

- Python 3.11+
- Python 3.11+; model runtimes are optional provider integrations.
- [Ollama](https://ollama.com/) only if you choose the bundled Ollama adapter.

## Install

From this directory:

```bash
python -m venv .venv
# Linux/macOS
source .venv/bin/activate
# Windows PowerShell: .venv\Scripts\Activate.ps1

python -m pip install --upgrade pip
python -m pip install -e ".[dev]"
```

## First local inference (optional Ollama adapter)

For this example only, start Ollama and ensure the model is available with `ollama pull qwen2.5:7b`, then run:

```python
import asyncio
from qae import AgentOrchestrator, AgentRuntime, AgentSpec, AgentTask, OllamaProvider

async def main():
    runtime = AgentRuntime(OllamaProvider(), default_model="qwen2.5:7b")
    agents = AgentOrchestrator(runtime)
    agents.register(AgentSpec(
        name="researcher",
        role="Research and analysis",
        system_prompt="You are a careful research assistant. State uncertainty clearly.",
    ))
    result = await agents.dispatch(AgentTask(
        id="task-001",
        description="Explain the key components of a safe multi-agent architecture.",
        assigned_to="researcher",
    ))
    print(result.content)

asyncio.run(main())
```

Ollama defaults to `http://127.0.0.1:11434`. Pass a different `base_url` to
`OllamaProvider` when required.

## Development

```bash
python -m pytest
python -m ruff check .
```

## Current scope and safety boundary

This is an early runtime slice: agent specifications, task/result contracts, an Ollama
chat adapter, and an in-process orchestrator. It does **not** yet provide durable task
queues, persistent memory, dynamic agent creation, tool execution, shell access, or a
sandbox. Model output is treated as untrusted text and is never executed.

The current Quoravel integration is deliberately limited to text inference: the QAE HTTP
API is consumed by the `QAEProvider` adapter in `@quoravel/ai-core`, with a working
example in `starters/default-app`. This does not imply integration with every AI
package in the monorepo. Persistent storage and memory, bounded orchestration, a
permissioned tool registry, isolated execution, and a broader API/dashboard remain
future milestones.


## HTTP API untuk integrasi Quoravel

QAE menyediakan endpoint chat-completions lokal agar aplikasi TypeScript Quoravel dapat menggunakan runtime Python melalui kontrak `@quoravel/ai-core`.

Jalankan server setelah Ollama aktif dan model tersedia:

```bash
QAE_MODEL=qwen2.5:7b QAE_API_KEY=change-this-local-secret python -m qae_http
```

Server default hanya bind ke `127.0.0.1:8765`. Atur `QAE_HOST` hanya bila memang perlu menerima koneksi dari host/container lain; bearer token wajib untuk bind non-loopback. Karena server bawaan memakai HTTP tanpa TLS, gunakan hanya pada jaringan privat tepercaya atau tempatkan di belakang reverse proxy TLS sebelum menerima koneksi jaringan yang tidak tepercaya. Endpoint:

- `GET /health` — health check.
- `POST /v1/chat/completions` — request JSON berisi `model` dan `messages` (role system/user/assistant).

Batas request adalah 1 MiB dan 100 pesan. Endpoint tidak mengaktifkan CORS, streaming, tool execution, atau shell. Statistik token belum disediakan oleh adapter Ollama sehingga `usage` bernilai null.

### Menghubungkan website starter

Starter `starters/default-app` memakai adapter `QAEProvider` melalui `@quoravel/ai-core`. Atur environment server:

```dotenv
QAE_BASE_URL=http://127.0.0.1:8765
QAE_MODEL=qwen2.5:7b
QAE_API_KEY=change-this-local-secret
```

Endpoint aplikasi `POST /api/ai/chat` dilindungi autentikasi session, CSRF middleware global, dan rate limit. Kirim JSON `{ "prompt": "..." }`; API mengembalikan `{ "ok": true, "data": { "content": "..." } }`. Jalankan QAE terpisah dari proses Node.js, lalu jalankan starter seperti biasa.


## Provider-neutral model routing

QAE defines a small asynchronous `ModelProvider` contract. Applications inject any implementation that satisfies this contract; QAE itself does not require Ollama, a cloud API, or a specific model runtime. `ModelRouter` maps explicit model IDs to provider instances, so a Quoravel-native inference backend can be registered alongside optional local and hosted providers:

```python
from qae import AgentRuntime, ModelRouter
from qae import OllamaProvider  # optional adapter, not required by the router

router = ModelRouter()
router.register(quoravel_native_provider, ["quoravel-small"])
router.register(OllamaProvider(), ["qwen2.5:7b"])
runtime = AgentRuntime(router, default_model="quoravel-small")
```

The example's `quoravel_native_provider` is an application-supplied implementation; QAE does not yet ship a native neural-network inference engine or Quoravel-trained weights. Provider routing is implemented now, while native tokenizer/model architecture, training, weights, and native inference remain explicit future milestones. Unknown model IDs fail closed instead of silently switching to a different provider.

A provider can wrap a local runtime, a hosted model API, or a future Quoravel-native engine. Keep credentials in server-side configuration and apply each provider's data-handling policy before routing user content.


## Quoravel model primitives (early foundation)

The separate `quoravel_model` Python package begins the Quoravel-owned model
stack. It currently provides two dependency-free tokenizers:

- `ByteTokenizer`: stable UTF-8 byte IDs (0–255), reserved special-token IDs,
  lossless Unicode round trips, and versioned JSON save/load.
- `BPETokenizer`: learns deterministic byte-level BPE merges from a local text
  corpus, applies merge ranks consistently during encoding, preserves all
  UTF-8 bytes, supports special tokens, and saves/loads its versioned vocabulary.
- Both tokenizers expose batch encode/decode helpers and stable special-token ID
  mappings; batch operations preserve the exact single-text behavior.

Train a small tokenizer from local text:

```python
from quoravel_model import BPETokenizer

tokenizer = BPETokenizer.train(
    ["Quoravel builds its own AI model.", "Quoravel model engine."],
    vocab_size=320,
)
tokenizer.save("quoravel-tokenizer.json")
token_ids = tokenizer.encode("Quoravel model engine.")
assert tokenizer.decode(token_ids) == "Quoravel model engine."
```

The BPE implementation is an initial, transparent training baseline. It does
not yet include production-grade text normalization, pre-tokenization,
streaming corpus training, or optimized inference. It is not a language model
and does not provide model weights, neural-network layers, or inference. Those
remain separate, testable milestones.

## Reference CPU tensor engine

Quoravel now includes an early, dependency-free tensor reference implementation:

```python
from quoravel_model import Tensor

inputs = Tensor.from_nested([[1, 2, 3], [4, 5, 6]])
weights = Tensor.from_nested([[0.1, 0.2], [0.3, 0.4], [0.5, 0.6]])
logits = inputs.matmul(weights)
probabilities = logits.softmax()
```

The current API supports immutable row-major tensors, explicit shapes, nested
rectangular input, reshape, matrix transpose, same-shape elementwise addition
and multiplication, scalar arithmetic, two-dimensional matrix multiplication,
ReLU, and numerically stable softmax over the final axis. Invalid shapes,
non-finite inputs, and incompatible operations fail explicitly.

This is a pure-Python CPU reference backend intended for correctness and API
development, not high-performance training. Tensor reverse-mode automatic
differentiation, trainable parameters, SGD, basic neural-network layers, and a
small supervised training loop are now available as separate composable
primitives. GPU/native kernels, model-weight serialization, transformer
architectures, and a production inference runtime remain future milestones.
No NumPy, PyTorch, Ollama, or cloud API dependency is introduced by this
reference foundation.


## Scalar automatic differentiation (early foundation)

The reference engine now includes a small reverse-mode automatic differentiation
primitive for scalar computation graphs:

```python
from quoravel_model import Value

weight = Value(0.5)
bias = Value(0.1)
prediction = weight * 2.0 + bias
loss = (prediction - 1.0) ** 2
loss.backward()

print(weight.grad, bias.grad)
```

`Value` supports scalar addition, subtraction, multiplication, division,
constant powers, and ReLU. Backpropagation visits the reachable graph in
topological order, accumulates gradients across shared paths, accepts an initial
gradient, and resets gradients before each backward pass. The implementation
rejects non-finite scalar inputs and gradients, division by zero, and undefined
power operations.

Tensor-wide reverse-mode autograd is available as an early reference
implementation through TensorValue. It supports same-shape elementwise
addition and multiplication, rank-two matrix multiplication, ReLU, and sum
reduction. Backpropagation supports an explicit output-gradient seed, shared
path accumulation, graph traversal, and gradient reset between calls. The
tests include analytical checks and a central finite-difference check for
matrix multiplication.

This remains a correctness-first CPU implementation. Broadcasting, tensor
division, softmax gradients, batched/high-rank matrix multiplication, model
weight serialization, and a production training pipeline are not implemented
yet. The basic in-memory dataset and supervised training utilities are
documented below.

## Neural-network layers

The first trainable layer primitives build on the tensor autograd and optimizer
APIs. `Linear` accepts rank-two batches shaped `(batch, in_features)`, uses
seeded Xavier-uniform weight initialization and zero bias initialization, and
exposes its trainable parameters to `SGD`. `ReLU` is available as a callable
activation. This reference layer intentionally does not implement implicit
broadcasting, GPU kernels, normalization, dropout, or transformer blocks.

```python
from quoravel_model import Linear, ReLU, SGD, Tensor, TensorValue

layer = Linear(4, 8, seed=7)
optimizer = SGD(layer.parameters(), learning_rate=0.01)
inputs = TensorValue(Tensor.ones((2, 4)))
predictions = ReLU()(layer(inputs))
loss = predictions.sum()
loss.backward()
optimizer.step()
```

## Trainable parameters and SGD

A minimal trainable parameter and stochastic gradient descent optimizer are
available for experiments:

```python
from quoravel_model import Parameter, SGD, Tensor

weight = Parameter(Tensor.from_nested([[0.5, -0.2]]))
optimizer = SGD([weight], learning_rate=0.01, weight_decay=0.001)

prediction = (weight * Parameter(Tensor.ones((1, 2)))).sum()
prediction.backward()
optimizer.step()
```

`Parameter` is a leaf tensor intended to be updated by an optimizer. `SGD`
supports a finite positive learning rate and optional coupled L2 weight decay.
An update validates all candidate parameter values before applying any of them,
then clears gradients and starts a fresh leaf graph. Call `optimizer.zero_grad()`
when accumulating gradients across multiple backward passes. This is a small
reference optimizer: momentum, adaptive methods, parameter groups, checkpoint
serialization, and distributed training are not included.


## Dataset, minibatches, and supervised training

The reference model package now includes an in-memory `TensorDataset` for
aligned rank-two input/target tensors. Its batch iterator supports deterministic
shuffling, configurable batch sizes, and an explicit `drop_last` option. The
training utilities provide mean-squared error (MSE), minibatch SGD training,
per-epoch loss history, example/step counters, and evaluation without parameter
updates.

```python
from quoravel_model import Linear, SGD, Tensor, TensorDataset, evaluate, train

dataset = TensorDataset(
    Tensor.from_nested([[1.0], [2.0], [3.0], [4.0]]),
    Tensor.from_nested([[2.0], [4.0], [6.0], [8.0]]),
)
model = Linear(1, 1, seed=7)
optimizer = SGD(model.parameters(), learning_rate=0.01)

history = train(
    model, dataset, optimizer,
    epochs=100, batch_size=2, shuffle=True, seed=7,
)
print(history.final_loss, evaluate(model, dataset))
```

The same seed and configuration produce the same minibatch ordering. The
training loop uses every example, including the final partial batch. This is a
small supervised MSE baseline, not a general-purpose training framework: it
does not yet include validation splitting, checkpoint/model-weight formats,
gradient clipping, learning-rate schedules, momentum/Adam, distributed or
streaming datasets, language-model objectives, pretraining, or fine-tuning
pipelines. The model remains a small reference CPU implementation.

## Model checkpoints (initial Linear + SGD format)

Quoravel can save and restore a versioned JSON checkpoint for a `Linear`
model trained with `SGD`. The file contains named parameter tensors, their
shapes, optimizer hyperparameters, JSON metadata (for example the completed
epoch), and a SHA-256 integrity checksum. Writes use a temporary file followed
by an atomic replacement; loading validates the complete file and the target
architecture/optimizer before changing any parameter.

```python
from quoravel_model import Linear, SGD, Tensor, load_checkpoint, save_checkpoint

model = Linear(4, 8, seed=7)
optimizer = SGD(model.parameters(), learning_rate=0.01)
save_checkpoint("quoravel.qvc", model, optimizer, metadata={"epoch": 10})

# Recreate the same architecture and optimizer configuration to resume.
restored = Linear(4, 8, seed=99)
restored_optimizer = SGD(restored.parameters(), learning_rate=0.01)
metadata = load_checkpoint("quoravel.qvc", restored, restored_optimizer)
print(metadata["epoch"])
```

This first format intentionally supports `Linear` + `SGD` only. It stores
model weights and optimizer configuration, not optimizer momentum (SGD has
none), dataset state, random-number-generator state, or a complete arbitrary
model graph. Checkpoints are integrity-checked, not cryptographically
authenticated: do not load files from untrusted sources. Format migrations,
multi-layer model graphs, and a model registry are future work.


## Tokenizer batch preparation

Both tokenizers can prepare padded model batches with explicit special tokens,
truncation, and attention masks:

```python
from quoravel_model import BPETokenizer, prepare_batch

tokenizer = BPETokenizer.train(["Quoravel AI model"] * 20, vocab_size=320)
batch = prepare_batch(
    tokenizer,
    ["Halo Quoravel", "Belajar model bahasa"],
    padding=True,
    truncation=True,
    max_length=64,
    add_bos=True,
    add_eos=True,
)
input_ids = batch["input_ids"]
attention_mask = batch["attention_mask"]
```

The returned `attention_mask` marks real tokens with 1 and padding with 0;
`lengths` records each unpadded sequence length. Padding uses the tokenizer's
reserved PAD ID. This prepares token IDs for downstream training, but an
embedding layer, causal language-model objective, context-window handling,
and Transformer inference are still separate milestones.


## Native language-model building blocks (early CPU stage)

The reference model stack now includes trainable token embeddings, sinusoidal positional encoding, shifted causal-language-model batches, and masked next-token cross entropy:

```python
from quoravel_model import (
    BPETokenizer, TokenEmbedding, SinusoidalPositionalEncoding,
    make_causal_lm_batch, masked_cross_entropy,
)

tokenizer = BPETokenizer.train(["Quoravel builds its own AI."] * 20, vocab_size=320)
encoded = [tokenizer.encode("Quoravel builds AI")]
pad_id = tokenizer.special_token_ids["<|qv_pad|>"]
batch = make_causal_lm_batch(encoded, block_size=32, pad_id=pad_id)
embedding = TokenEmbedding(tokenizer.vocab_size, 64, padding_idx=pad_id)
hidden = embedding(batch.input_ids)
hidden = SinusoidalPositionalEncoding(32, 64)(
    hidden, batch_size=len(batch.input_ids), sequence_length=32
)
```

`TokenEmbedding` accumulates gradients for repeated token IDs and can exclude the padding row from updates. Positional encoding is deterministic and non-trainable. `make_causal_lm_batch` shifts each sequence by one token and returns an explicit loss mask so padded targets do not contribute to loss. `masked_cross_entropy` computes stable softmax cross entropy and its logits gradient for flattened `(batch * sequence, vocabulary)` logits.

This stage is not yet a complete language model: it does not include self-attention, a causal attention mask, Transformer decoder blocks, a complete LM training loop, or model checkpoint support for embeddings. The engine remains a pure-Python CPU reference implementation, not a performance runtime.

## Native Transformer decoder (early CPU stage)

The reference model stack now includes causal multi-head self-attention,
trainable per-token layer normalization, pre-normalized decoder blocks, and a
decoder-only Transformer language model. The implementation uses the existing
pure-Python tensor/autograd primitives and is intended for tiny correctness
experiments rather than performance workloads.

~~~python
from quoravel_model import (
    BPETokenizer, SGD, TransformerLanguageModel,
    make_causal_lm_batch, masked_cross_entropy,
)

corpus = [
    "Quoravel builds independent AI systems.",
    "A native model should run without a hosted API.",
] * 8
tokenizer = BPETokenizer.train(corpus, vocab_size=320)
pad_id = tokenizer.special_token_ids["<|qv_pad|>"]
encoded = [tokenizer.encode(text) for text in corpus]
batch = make_causal_lm_batch(
    encoded, block_size=32, pad_id=pad_id, truncation=True
)
model = TransformerLanguageModel(
    vocab_size=tokenizer.vocab_size, model_dim=32, num_heads=4,
    num_layers=2, feed_forward_dim=64, max_length=32,
    padding_idx=pad_id, seed=7,
)
optimizer = SGD(model.parameters(), learning_rate=0.001)
logits = model(batch.input_ids, attention_mask=batch.loss_mask)
loss = masked_cross_entropy(logits, batch.target_ids, batch.loss_mask)
loss.backward()
optimizer.step()
~~~

This example performs one training step, not a complete pretraining pipeline.
The reference attention applies a causal mask and excludes padded keys.
Transformer checkpoint serialization, optimized/GPU kernels, dropout,
distributed training, large-corpus streaming, and a complete language-model
trainer remain future work. Existing checkpoint support is still limited to
Linear and Sequential models. Checkpoints are integrity-checked, not
authenticated; do not load files from untrusted sources.


## Causal language-model training and generation

The reference engine now includes token-weighted causal-LM training and
evaluation helpers. Long token sequences are split into adjacent context
windows so next-token targets are preserved across windows. Training uses the
existing SGD optimizer and masked cross entropy.

~~~python
from quoravel_model import (
    BPETokenizer, SGD, TransformerLanguageModel,
    generate, train_language_model,
)

corpus = ["Quoravel builds native AI.", "Native AI can run locally."] * 8
tokenizer = BPETokenizer.train(corpus, vocab_size=300)
pad_id = tokenizer.special_token_ids["<|qv_pad|>"]
sequences = [tokenizer.encode(text) for text in corpus]
model = TransformerLanguageModel(
    vocab_size=tokenizer.vocab_size, model_dim=32, num_heads=4,
    num_layers=2, feed_forward_dim=64, max_length=64,
    padding_idx=pad_id, seed=7,
)
optimizer = SGD(model.parameters(), learning_rate=0.001)
history = train_language_model(
    model, sequences, optimizer, epochs=2, batch_size=4,
    block_size=64, pad_id=pad_id, seed=7,
)
prompt = tokenizer.encode("Quoravel")
output_ids = generate(
    model, prompt, max_new_tokens=24, do_sample=True,
    temperature=0.8, top_k=40, seed=7,
)
print(tokenizer.decode(output_ids, skip_special_tokens=True))
~~~

Generation supports deterministic greedy decoding, seeded sampling,
temperature, top-k filtering, EOS stopping, and context truncation. It currently
recomputes the full context at every step; KV caching and token streaming are
not implemented. Transformer checkpoints now save architecture metadata and
all trainable parameters alongside the SGD configuration. Checkpoint hashes
detect accidental corruption but do not authenticate the source.
