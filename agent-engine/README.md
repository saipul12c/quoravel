# Quoravel Agent Engine

The Quoravel Agent Engine (QAE) is a local-first Python runtime for agents and
Quoravel-owned model research. It is a separate Python subproject; the
TypeScript workspace remains independently installable.

The architecture is **native-first and provider-agnostic**:
- Quoravel's own CPU reference model engine can be used directly.
- Ollama is an optional local provider.
- Applications can inject additional local or hosted providers through the
  same asynchronous \`ModelProvider\` contract.
- No cloud API, Ollama process, or external model service is mandatory for the
  native Python model path.

## Requirements and installation

- Python 3.11+
- No mandatory third-party runtime dependencies.
- Ollama is needed only when choosing the optional \`OllamaProvider\`.

From this directory:

~~~bash
python -m venv .venv
# Linux/macOS
source .venv/bin/activate
# Windows PowerShell: .venv\Scripts\Activate.ps1

python -m pip install --upgrade pip
python -m pip install -e ".[dev]"
~~~

Run the Python quality checks:

~~~bash
python -m pytest
python -m ruff check .
~~~

## QAE runtime

QAE provides:
- \`AgentSpec\`, \`AgentTask\`, and \`AgentResult\` contracts.
- \`AgentRuntime\` and an in-process \`AgentOrchestrator\`.
- An asynchronous \`ModelProvider\` protocol.
- \`ModelRouter\`, which maps explicit model IDs to provider instances and
  rejects unknown or duplicate IDs.
- Optional \`OllamaProvider\`.
- \`NativeModelProvider\`, which runs a Quoravel Transformer and tokenizer
  in-process without an external runtime.

The runtime treats model output as untrusted text. It does not execute
model-generated shell commands or arbitrary code. Durable task queues,
persistent agent memory, permissioned tool execution, and sandboxing remain
separate future milestones.

### Optional Ollama provider

For this path only, start Ollama and pull a model:

~~~bash
ollama pull qwen2.5:7b
~~~

~~~python
import asyncio
from qae import AgentOrchestrator, AgentRuntime, AgentSpec, AgentTask, OllamaProvider

async def main():
    runtime = AgentRuntime(OllamaProvider(), default_model="qwen2.5:7b")
    agents = AgentOrchestrator(runtime)
    agents.register(AgentSpec(
        name="researcher",
        role="Research and analysis",
        system_prompt="State uncertainty clearly.",
    ))
    result = await agents.dispatch(AgentTask(
        id="task-001",
        description="Explain a safe multi-agent architecture.",
        assigned_to="researcher",
    ))
    print(result.content)

asyncio.run(main())
~~~

Ollama defaults to \`http://127.0.0.1:11434\`. Configure a different
\`base_url\` when needed. This adapter is optional and is not part of the
native inference path.

## Durable autonomous execution and recovery

Pass a `RunEnvelopeStore` to `AutonomousAgentRuntime.run` to persist
settled iteration boundaries. Each snapshot includes the goal, observations,
plan/results, evaluation, failure-detector state, and remaining active-runtime
budget. The result exposes `checkpoint_revision`.

~~~python
from qae_autonomous import SQLiteRunEnvelopeStore

store = SQLiteRunEnvelopeStore("qae-runs.sqlite3")
result = await runtime.run(goal, store=store)
print(result.status, result.checkpoint_revision)
~~~

A `ready` envelope can be resumed with
`await runtime.resume(goal_id, store=store, allow_replay=True)`. The explicit
acknowledgement is mandatory: a crash during an iteration may happen after an
external side effect but before its result is checkpointed. Resuming can replay
that iteration and duplicate side effects. Opt in only when executor operations
are idempotent or replay is acceptable. Approval callbacks run again for
replayed steps; pending approvals are never silently approved.

Snapshots are written only after all steps and evaluation for an iteration
settle. Mid-iteration cancellation, timeout, approval denial, and max-step
exhaustion do not replace the previous settled snapshot. Completed, failed,
and iteration-budget-incomplete envelopes are terminal. Remaining timeout is
active-runtime duration; process downtime is paused. Optimistic revisions reject
stale concurrent writers. This is not a distributed queue, worker lease,
exactly-once execution, or transactional side-effect mechanism.

## Quoravel-owned model engine

The \`quoravel_model\` package is a dependency-free, pure-Python CPU reference
engine. It prioritizes explicit shapes, deterministic behavior, and
correctness over speed.

### Tokenizers and input preparation

- \`ByteTokenizer\`: lossless UTF-8 byte IDs, reserved special tokens, and
  versioned JSON save/load.
- \`BPETokenizer\`: deterministic byte-level BPE merges learned from local text
  corpora, with versioned JSON save/load.
- Both tokenizers support batch encode/decode.
- \`prepare_batch\` provides BOS/EOS insertion, padding, truncation, lengths,
  and attention masks.

~~~python
from quoravel_model import BPETokenizer, prepare_batch

tokenizer = BPETokenizer.train(
    ["Quoravel builds its own AI.", "Native models run locally."] * 20,
    vocab_size=320,
)
tokenizer.save("tokenizer.json")
batch = prepare_batch(
    tokenizer,
    ["Quoravel native AI", "Model engine"],
    padding=True,
    truncation=True,
    max_length=64,
    add_bos=True,
    add_eos=True,
)
~~~

Newly trained BPE tokenizers default to Unicode NFC normalization and a
deterministic Unicode-category pre-tokenizer. It keeps contiguous letters and
combining marks, numbers, whitespace, punctuation, symbols, and other
characters in separate segments, so learned merges never cross those
boundaries. Pass normalization="none" and pre_tokenizer="none" to retain
legacy raw-text behavior. Direct construction also defaults to the legacy
configuration.

Tokenizer JSON version 2 stores both text-processing settings. Version 1
artifacts remain loadable with their original none/none behavior and
unchanged merge/special-token IDs. NFC tokenizers encode canonically equivalent
Unicode text identically and decode to NFC-normalized text. Streaming BPE
corpus training remains future work.

### Tensors, autograd, layers, and optimization

The engine includes:
- Immutable row-major CPU tensors and rank-two matrix multiplication.
- Scalar and tensor reverse-mode automatic differentiation.
- Trainable \`Parameter\` values and plain SGD with optional coupled L2 weight
  decay.
- \`Linear\`, \`ReLU\`, and \`Sequential\` neural-network layers.
- In-memory \`TensorDataset\`, deterministic minibatches, MSE training, and
  evaluation.

~~~python
from quoravel_model import Linear, SGD, Tensor, TensorValue

layer = Linear(4, 8, seed=7)
optimizer = SGD(layer.parameters(), learning_rate=0.01)
inputs = TensorValue(Tensor.ones((2, 4)))
loss = layer(inputs).sum()
loss.backward()
optimizer.step()
~~~

This is a small correctness-first CPU implementation. It does not provide
GPU/native kernels, broadcasting, distributed training, momentum/Adam,
parameter groups, or high-performance tensor execution.

### Decoder-only Transformer

The current native language-model architecture includes:
- Trainable token embeddings and sinusoidal positional encoding.
- Causal multi-head self-attention with padding-key masking.
- Trainable LayerNorm and pre-normalized residual decoder blocks.
- A decoder-only \`TransformerLanguageModel\` with vocabulary logits.
- Reverse-mode gradients for the implemented tensor graph.

~~~python
from quoravel_model import TransformerLanguageModel

model = TransformerLanguageModel(
    vocab_size=320,
    model_dim=32,
    num_heads=4,
    num_layers=2,
    feed_forward_dim=64,
    max_length=128,
    padding_idx=258,
    seed=7,
)
~~~

The model is an early CPU reference for tiny experiments, not a pretrained
LLM or production inference runtime. It currently has no dropout, GPU kernels,
distributed execution, or optimized native attention kernels.

### Causal language-model training

\`train_language_model\` trains the decoder using shifted next-token targets
and masked cross entropy. Long token sequences are split into adjacent context
windows; each next window reuses the previous window's final token as context.
Loss and work counters are token-weighted.

~~~python
from quoravel_model import (
    BPETokenizer, SGD, TransformerLanguageModel, train_language_model,
)

corpus = ["Quoravel builds native AI.", "Native AI runs locally."] * 8
tokenizer = BPETokenizer.train(corpus, vocab_size=320)
pad_id = tokenizer.special_token_ids["<|qv_pad|>"]
sequences = [tokenizer.encode(text) for text in corpus]

model = TransformerLanguageModel(
    vocab_size=tokenizer.vocab_size,
    model_dim=32,
    num_heads=4,
    num_layers=2,
    feed_forward_dim=64,
    max_length=128,
    padding_idx=pad_id,
    seed=7,
)
optimizer = SGD(model.parameters(), learning_rate=0.001)
history = train_language_model(
    model,
    sequences,
    optimizer,
    epochs=2,
    batch_size=4,
    block_size=128,
    pad_id=pad_id,
    seed=7,
    validation_sequences=[tokenizer.encode("Held-out validation text.")],
)
print(history.final_loss, history.validation_losses, history.tokens_seen)
~~~

\`evaluate_language_model\` reports token-weighted next-token cross entropy
Training can resume deterministically after interruption. The returned
`history.state` records the next epoch, shuffle seed/configuration, cumulative
metrics, learning-rate schedule configuration, and a SHA-256 fingerprint of
the prepared token dataset. Training supports constant (default), linear, and
cosine epoch-based learning-rate schedules. For a scheduled run, set
`learning_rate_schedule`, `min_learning_rate`, and `schedule_total_epochs`; keep
the same values when resuming. Store the state in
checkpoint metadata; restore model weights with `load_checkpoint`, then pass
the restored state back to `train_language_model`:

~~~python
from quoravel_model import LanguageModelTrainingState, load_checkpoint, save_checkpoint

save_checkpoint(
    "native-model.qvc", model, optimizer,
    metadata={"training_state": history.state.to_dict()},
)
metadata = load_checkpoint("native-model.qvc", model, optimizer)
resume_state = LanguageModelTrainingState.from_dict(metadata["training_state"])
history = train_language_model(
    model, sequences, optimizer,
    epochs=2, batch_size=4, block_size=128, pad_id=pad_id, seed=7,
    state=resume_state,
)
~~~

The dataset fingerprint and training configuration are checked on resume to
prevent accidentally continuing with different token data or settings. This
reproduces epoch ordering and plain-SGD updates; it does not snapshot an
external data source, tokenizer files, or arbitrary application state.

For larger corpora, JSONLTokenDataset reads one token sequence per
JSONL line without loading the complete corpus into memory. Each record is a
JSON array of integer token IDs. The loader enforces line-size, sequence-length,
and vocabulary bounds, supports repeated iteration, and fingerprints the
source file with SHA-256. The trainer streams context windows into minibatches
and uses a deterministic bounded shuffle buffer (configurable with
shuffle_buffer_size) rather than allocating a full-corpus permutation.
Training and validation can independently use file-backed streams. The source
files must remain unchanged during a run; their fingerprints are checked
between epochs and when evaluating. Resume state records the shuffle-buffer
size and remains backward-compatible with training-state versions 1–3.

~~~python
from quoravel_model import JSONLTokenDataset, train_language_model

training_data = JSONLTokenDataset(
    "train.tokens.jsonl", vocab_size=tokenizer.vocab_size,
)
validation_data = JSONLTokenDataset(
    "validation.tokens.jsonl", vocab_size=tokenizer.vocab_size,
)
history = train_language_model(
    model, training_data, optimizer,
    epochs=3, batch_size=8, block_size=128, pad_id=pad_id,
    shuffle=True, shuffle_buffer_size=2048,
    validation_sequences=validation_data,
)
~~~

The in-memory sequence API remains supported. Streaming reduces corpus memory
to a bounded shuffle buffer plus minibatches, but each individual sequence is
still bounded by the configured loader limit. Mixed precision, distributed
training, and streaming BPE vocabulary learning are not implemented.

### Generation

\`generate\` supports greedy decoding, seeded sampling, temperature, top-k
filtering, EOS stopping, and context truncation.

~~~python
from quoravel_model import generate, generate_batch

prompt_ids = tokenizer.encode("Quoravel")
output_ids = generate(
    model,
    prompt_ids,
    max_new_tokens=32,
    do_sample=True,
    temperature=0.8,
    top_k=40,
    seed=7,
)
print(tokenizer.decode(output_ids, skip_special_tokens=True))

# Cache-aware decoding for prompts with different lengths.
batch_output_ids = generate_batch(
    model,
    [prompt_ids, prompt_ids],
    max_new_tokens=16,
    do_sample=False,
)
~~~

Generation prefills the prompt once and then uses a per-layer key/value cache
for incremental decoding. When the context window fills, the cache is rebuilt
from the retained sliding window to preserve context-truncation behavior. The
cache is request-local. `generate_batch` now keeps an independent KV cache per
sequence and accepts different prompt lengths, avoiding full-prefix
recomputation during ordinary decode steps. `ContinuousBatchGenerator` exposes
request admission, one-token-per-active-request stepping, cancellation, and
completion tracking; new requests can join between steps without resetting
active caches. This scheduler currently invokes the reference model per
sequence rather than fusing work into batched tensor kernels, so it is a
correctness-oriented continuous-batching foundation, not a high-throughput
serving engine. Sliding-window rollover rebuilds only the affected request's
cache. The CPU matrix multiplication kernel uses row-major-friendly i-k-j
traversal. Fused batched attention kernels and high-throughput serving remain future performance milestones.

### Reproducible inference benchmarks

Run the dependency-free microbenchmark from the `agent-engine` directory:

~~~bash
python benchmarks/benchmark_generation.py --warmup 2 --iterations 7
~~~

The report compares cached decoding with a full-prefix reference decoder, and
serial multi-request generation with the continuous scheduler. It checks token
output equivalence before measuring and reports median, minimum, p90, and
generated tokens per second as JSON. Use `--output benchmark-results/run.json`
to save a report.

Causal attention also has a focused memory/latency benchmark:

~~~bash
python benchmarks/benchmark_attention.py --batch-size 2 --sequence-length 32 --warmup 2 --iterations 7
python benchmarks/benchmark_attention.py --matrix --warmup 2 --iterations 7 --output benchmark-results/attention-matrix.json
~~~

It compares compact lower-triangular probability storage with the previous
dense reference, batched execution with independent per-sequence execution,
and fused Q/K/V projection with three independent Linear layers. Output
correctness is checked before timing. The compact buffer stores
`B * H * S * (S + 1) / 2` values instead of `B * H * S * S`, reducing
probability-buffer storage by nearly half for long sequences. The benchmark
also reports median/min/max timings for each comparison. CI runs a small
smoke configuration on Ubuntu/Python 3.13 and prints the JSON report; it does
not enforce host-dependent performance thresholds.

### Model checkpoints

Versioned JSON checkpoints support \`Linear\`, \`Sequential\`, and
\`TransformerLanguageModel\` models with SGD. A checkpoint stores architecture
configuration, named parameter values, SGD hyperparameters, JSON metadata, and
a SHA-256 integrity checksum. Saving uses an atomic file replacement; loading
validates the complete document and target architecture before mutating model
parameters.

~~~python
from quoravel_model import load_checkpoint, save_checkpoint

save_checkpoint(
    "native-model.qvc",
    model,
    optimizer,
    metadata={"epoch": 2, "tokenizer": "tokenizer.json"},
)

# Recreate the same model architecture and SGD configuration first.
load_checkpoint("native-model.qvc", model, optimizer)
~~~

The checkpoint does not store a tokenizer file, RNG state, dataset cursor, or
optimizer momentum. Plain SGD has no momentum state. SHA-256 detects accidental
corruption; it does not authenticate the checkpoint publisher. Do not load
checkpoints from untrusted sources.

## Native model provider in QAE

A trained model can be routed through QAE without Ollama or a hosted API. The
model and tokenizer must have matching vocabulary sizes. Recreate the same
model architecture and optimizer configuration before loading its checkpoint.

~~~python
import asyncio
from quoravel_model import BPETokenizer, SGD, TransformerLanguageModel, load_checkpoint
from qae import AgentRuntime, AgentSpec, AgentTask, ModelRouter, NativeModelProvider

tokenizer = BPETokenizer.load("tokenizer.json")
pad_id = tokenizer.special_token_ids["<|qv_pad|>"]
model = TransformerLanguageModel(
    vocab_size=tokenizer.vocab_size,
    model_dim=32,
    num_heads=4,
    num_layers=2,
    feed_forward_dim=64,
    max_length=128,
    padding_idx=pad_id,
)
optimizer = SGD(model.parameters(), learning_rate=0.001)
load_checkpoint("native-model.qvc", model, optimizer)

native = NativeModelProvider(
    model,
    tokenizer,
    max_new_tokens=96,
    do_sample=False,
)
router = ModelRouter().register(native, ["quoravel-native"])
runtime = AgentRuntime(router, default_model="quoravel-native")

async def main():
    result = await runtime.run(
        AgentSpec("worker", "assistant", "Be concise."),
        AgentTask("task-1", "Explain native inference.", "worker"),
    )
    print(result.content)

asyncio.run(main())
~~~

One \`NativeModelProvider\` instance owns one in-memory model/tokenizer pair;
register it under the model ID or aliases routed to that model. Its current
prompt format is a basic System/User/Assistant text template, not a trained
chat template. Inference runs in a worker thread so it does not block the
asyncio event loop. The reference model remains CPU-bound and intended for
small experiments.

### Incremental streaming

The native generation loop is also exposed as `generate_tokens`, a lazy iterator
that yields each generated token and can be closed early. `NativeModelProvider.stream_complete`
decodes and yields text incrementally while running one bounded token step at a
time in a worker thread. QAE's HTTP endpoint accepts `"stream": true` and emits
OpenAI-compatible server-sent events, ending with `data: [DONE]`. Providers that
only implement `complete` remain compatible; their completed response is sent
as one content chunk. A disconnected HTTP client stops requesting further
chunks, and the inference concurrency slot is released in all exit paths.

## Local HTTP API

QAE exposes an OpenAI-style chat-completions endpoint for local applications.
The server accepts any injected \`ModelProvider\`, including
\`NativeModelProvider\`.

The convenience command \`python -m qae_http\` currently starts the optional
Ollama adapter:

~~~bash
QAE_MODEL=qwen2.5:7b QAE_API_KEY=change-this-local-secret python -m qae_http
~~~

To serve a native model, construct it and pass the native provider to
\`qae_http.create_server\` from Python:

~~~python
from qae_http import create_server

server = create_server(
    native,
    default_model="quoravel-native",
    host="127.0.0.1",
    port=8765,
)
server.serve_forever()
~~~

The default bind is \`127.0.0.1:8765\`. A bearer token is mandatory for
non-loopback binds. The built-in server uses HTTP without TLS; use a trusted
private network or a TLS reverse proxy for remote access. Requests are limited
to 1 MiB and 100 messages. Streaming responses use OpenAI-style server-sent events when `stream: true` is
supplied. Providers without streaming support are returned as a single chunk.
CORS, tool execution, and shell access are not enabled. The optional Ollama adapter supports complete responses and incremental NDJSON streaming. The adapter currently reports \`usage: null\`.

## Quoravel TypeScript starter integration

\`starters/default-app\` includes a server-side \`QAEProvider\` adapter through
\`@quoravel/ai-core\`. Configure the server environment:

~~~dotenv
QAE_BASE_URL=http://127.0.0.1:8765
QAE_MODEL=qwen2.5:7b
QAE_API_KEY=change-this-local-secret
~~~

The starter's \`POST /api/ai/chat\` route is protected by session
authentication, CSRF middleware, and rate limiting. Run QAE separately from
the Node.js process, then start the starter normally. The starter can point
at a native QAE HTTP server by setting \`QAE_MODEL=quoravel-native\` and using
the native provider in \`create_server\`.

## Current limitations

- The Transformer is a pure-Python CPU reference, not a pretrained or
  production-grade LLM.
- No pretrained Quoravel weights are bundled or distributed.
- No GPU/native optimized kernels, fused batched KV-cache kernels, or distributed training. The continuous scheduler maintains request-local caches but currently executes each sequence separately.
- JSONL token-sequence streaming is supported with bounded-buffer shuffling; mixed precision and distributed training are not implemented.
- BPE uses deterministic Unicode NFC normalization and category-based pre-tokenization; it is not a GPT-style regex tokenizer.
- Artifact storage is local and does not authenticate publishers or provide
  remote distribution/access control.
- QAE orchestration is in-process; durable queues, persistent memory, a
  permissioned tool system, and isolated execution are not implemented.

These limitations are deliberate and explicit. The project is building the
native stack incrementally without claiming capabilities before they are
implemented and tested.


### Portable native model artifacts and local registry

A native Transformer and its tokenizer can be stored as one immutable artifact
directory. The versioned manifest records architecture, tokenizer identity,
optimizer configuration, metadata, file sizes, and SHA-256 checksums. Both
model checkpoint and tokenizer are validated before model reconstruction.
Writes use a temporary sibling directory and atomic rename; an existing model
ID is never overwritten.

~~~python
from quoravel_model import ModelRegistry

registry = ModelRegistry("./models")
registry.register(
    "quoravel-small-v1",
    model,
    tokenizer,
    optimizer,
    metadata={"training_run": "experiment-001", "epoch": 2},
)

loaded = registry.load("quoravel-small-v1")
print(loaded.model, loaded.tokenizer.vocab_size)
~~~

The registry supports safe model IDs, listing, and validated loading. The
current artifact format supports Quoravel's decoder-only TransformerLanguageModel
with SGD and ByteTokenizer or BPETokenizer. SHA-256 detects accidental changes
but does not authenticate publishers. Do not load artifacts from untrusted
sources.

QAE can construct a native provider directly from a validated artifact:

~~~python
from qae import NativeModelProvider

provider = NativeModelProvider.from_artifact(
    "./models/quoravel-small-v1",
    max_new_tokens=64,
    do_sample=False,
)
~~~


### Fused query/key/value projection

The attention module computes Q/K/V in one fused Python traversal while
retaining the three legacy Linear parameter objects and checkpoint layout.
Its custom backward pass is tested against three independent Linear
projections for both outputs and gradients. Incremental KV-cache decoding uses
the same fused projection. This reduces repeated projection traversal and
intermediate dispatch overhead, but it is not a low-level fused GEMM kernel.
The benchmark compares its wall-clock cost with three independent Linear
calls; no speedup is claimed without measurements on the target host.


### Batched causal-attention execution

The reference CPU attention kernel now precomputes compact causal source
windows once per batch item and reuses them in forward and backward execution.
The inner loops avoid per-query score tuple construction and use reusable
numeric score buffers. Batch items remain isolated, and mask/causal semantics
are unchanged. The batched-versus-independent output and input-gradient
equivalence test guards this path. This is a Python reference-kernel
optimization; benchmark results, not operation counts alone, determine
whether it improves wall-clock performance.


## Bounded autonomous goal execution

The optional autonomous layer composes the existing provider and orchestrator
contracts. It creates a dependency-aware plan, dispatches bounded subtasks,
evaluates the evidence, and may re-plan when the goal is not complete.

```python
import asyncio

from qae import AgentOrchestrator, AgentRuntime, AgentSpec
from qae_autonomous import (
    AutonomousAgentRuntime,
    GoalSpec,
    ModelGoalEvaluator,
    ModelPlanGenerator,
    OrchestratorStepExecutor,
)

async def main(provider):
    agents = AgentOrchestrator(AgentRuntime(provider, default_model="quoravel-local"))
    agents.register(AgentSpec("researcher", "Research", "Be accurate and cite uncertainty."))
    agents.register(AgentSpec("writer", "Writer", "Write concise, evidence-based output."))

    runtime = AutonomousAgentRuntime(
        planner=ModelPlanGenerator(
            provider, "quoravel-local", available_agents=("researcher", "writer")
        ),
        executor=OrchestratorStepExecutor(agents),
        evaluator=ModelGoalEvaluator(provider, "quoravel-local"),
    )
    result = await runtime.run(GoalSpec(
        id="report-001",
        description="Prepare a short report on the requested topic.",
        success_criteria=("The report answers the request", "The report is internally consistent"),
        max_iterations=3,
        max_steps=8,
        timeout_seconds=180,
    ))
    print(result.status, result.error)

# In your application, pass a configured NativeModelProvider or other ModelProvider:
# asyncio.run(main(provider))
```

The autonomous layer supports dependency validation, iteration/step/time budgets,
cancellation, optional human approval, and event callbacks. It reuses the
existing AgentOrchestrator for subtask dispatch. This first milestone is a
bounded text-planning/execution loop: it does not execute shell commands or
model-generated code, and it does not yet provide persistent memory, external
tool execution, durable queues, or multi-process recovery.


### SQLite checkpoint persistence

The autonomous layer also exposes a replaceable `CheckpointStore` protocol and
an optional `SQLiteCheckpointStore` implementation. SQLite uses Python's
standard library; checkpoint reads/writes run off the event loop, and writes
use optimistic revisions to reject stale updates:

```python
from qae_autonomous import AutonomousCheckpoint, SQLiteCheckpointStore

async def persist_checkpoint(database_path):
    store = SQLiteCheckpointStore(database_path)
    checkpoint = AutonomousCheckpoint(
        goal_id="report-001",
        iteration=1,
        steps_executed=2,
    )
    revision = await store.save(checkpoint)  # expected revision defaults to 0
    stored = await store.load("report-001")
    assert stored is not None
    assert stored.revision == revision
```

This stores checkpoint snapshots, not a complete autonomous job. Runtime
checkpoint hooks, restart/resume orchestration, worker leases, durable queues,
schema migrations, and exactly-once side-effect handling are not implemented
by this storage slice. Use a persistent SQLite file path; in-memory databases
are intentionally rejected because each operation may run on a worker thread.


### Resumable run envelope contract

AutonomousRunEnvelope is the versioned container for a complete GoalSpec, an
iteration-boundary checkpoint, remaining timeout duration, and run status. It
stores a duration rather than a monotonic clock timestamp, which cannot be
compared across process restarts:

~~~python
from qae_autonomous import AutonomousCheckpoint, AutonomousRunEnvelope, GoalSpec

goal = GoalSpec(
    id="report-001",
    description="Prepare a short report",
    success_criteria=("The report answers the request",),
)
checkpoint = AutonomousCheckpoint(goal_id=goal.id, iteration=2, steps_executed=3)
envelope = AutonomousRunEnvelope(goal, checkpoint, remaining_timeout_seconds=90)
serialized = envelope.to_json()
restored = AutonomousRunEnvelope.from_json(serialized)
~~~

The envelope can be persisted independently with the replaceable
`RunEnvelopeStore` protocol and standard-library `SQLiteRunEnvelopeStore`:

~~~python
from qae_autonomous import (
    AutonomousCheckpoint,
    AutonomousRunEnvelope,
    GoalSpec,
    SQLiteRunEnvelopeStore,
)

async def save_run(database_path):
    goal = GoalSpec(
        id="report-001",
        description="Prepare a short report",
        success_criteria=("The report answers the request",),
    )
    envelope = AutonomousRunEnvelope(
        goal,
        AutonomousCheckpoint(goal.id, iteration=2, steps_executed=3),
        remaining_timeout_seconds=90,
    )
    store = SQLiteRunEnvelopeStore(database_path)
    revision = await store.save(envelope)
    stored = await store.load(goal.id)
    assert stored is not None and stored.revision == revision
~~~

The run-envelope table is separate from checkpoint rows and uses the same
optimistic revision/CAS semantics. This is persistence only: runtime save/load
hooks, a resume controller, worker leases, durable queues, and schema
migrations are not implemented. A resumable snapshot must be captured only
after all steps and evaluation for an iteration have settled. In-flight
operations, pending approvals, and external side-effect idempotency are not
represented; no exactly-once execution guarantee is made. Use a persistent
SQLite file path; in-memory databases are rejected because each operation may
run on a worker thread.


### Durable step execution journal

For stronger recovery than iteration-boundary snapshots, pass a
`SQLiteStepExecutionJournal` to `run` and `resume`. The runtime stores a
stable per-step idempotency key and commits a write-ahead intent before calling
the executor, then stores the result immediately after it settles. Previously
settled results are reused without invoking the executor again.

A crash after an external side effect but before the result commit leaves an
ambiguous `started` record. The runtime fails closed instead of replaying it;
reconcile the external system before deciding how to proceed. This journal is
not exactly-once execution and does not replace provider idempotency keys,
worker leases, or a durable queue.


### Distributed-ready durable task queue

 `SQLiteTaskQueue` provides atomic task claims, expiring worker leases,
lease heartbeats, stale-worker fencing, bounded exponential retries, dead-letter
inspection/requeue, and persistent results. It is suitable for multiple workers
sharing a local SQLite database; it is not a network queue or a distributed
database. Tasks are delivered at least once. If a worker performs an external
side effect and crashes before committing completion, the task may be reclaimed;
executors must use provider idempotency keys or reconcile the side effect.

```python
from qae_task_queue import SQLiteTaskQueue

queue = SQLiteTaskQueue("qae-queue.sqlite3")
task = await queue.enqueue(
    task_id="goal-001:step-1", goal_id="goal-001",
    payload={"step": "research"}, max_attempts=4,
)
claimed = await queue.claim(worker_id="worker-a", lease_seconds=30)
if claimed is not None:
    # Execute through an explicitly permissioned executor; do not eval payloads.
    await queue.complete(
        task_id=claimed.task_id, worker_id="worker-a",
        lease_token=claimed.lease_token, result={"status": "completed"},
    )
```

The queue now has a dedicated autonomous dispatch adapter; see the Queue-to-autonomous runtime integration section below. It reuses the existing run-envelope store and step journal rather than duplicating runtime logic.



### Supervised durable workers

Use `QAEWorker` to consume the SQLite task queue with bounded concurrency,
periodic lease heartbeats, cancellation when lease ownership is lost, and
graceful draining on shutdown. The handler is an explicitly injected async
function; queue payloads are data and are never evaluated as code.

~~~python
from qae_task_queue import SQLiteTaskQueue
from qae_worker import QAEWorker

queue = SQLiteTaskQueue("qae-queue.sqlite3")

async def handle(task):
    # Validate task.payload and call only explicitly authorized services.
    return {"task_id": task.task_id, "status": "completed"}

worker = QAEWorker(
    queue,
    worker_id="worker-a",
    handler=handle,
    concurrency=4,
    lease_seconds=30,
)
await worker.serve()  # stop with worker.stop() from the owning application
~~~

The supervisor cancels the handler if a heartbeat reports a lost lease or a
queue heartbeat fails. Handler exceptions are returned to the queue's bounded
retry/dead-letter policy. Shutdown stops new claims and lets current handlers
settle. The queue remains at-least-once; cancellation cannot undo an external
side effect. Use provider idempotency keys and reconciliation for side-effecting
handlers. This supervisor is a local async lifecycle primitive, not a network
worker fleet manager or an autonomous-runtime integration.


### Queue-to-autonomous runtime integration

`enqueue_autonomous_goal` serializes a versioned `GoalSpec` into the durable
queue, and `AutonomousGoalTaskHandler` connects leased tasks to the existing
runtime, run-envelope store, and step journal:

```python
from qae_task_dispatch import AutonomousGoalTaskHandler, enqueue_autonomous_goal
from qae_task_queue import SQLiteTaskQueue
from qae_worker import QAEWorker

queue = SQLiteTaskQueue("qae.sqlite3")
# runtime, run_store, and step_journal are configured by the host application.
await enqueue_autonomous_goal(queue, goal, allow_replay=False)
worker = QAEWorker(
    queue, worker_id="agent-worker",
    handler=AutonomousGoalTaskHandler(runtime, run_store, step_journal),
    concurrency=2,
)
await worker.serve()
```

The queue task ID, queue goal ID, and serialized goal ID must match. A terminal
run envelope is returned without re-executing steps if a worker crashed after
persisting the runtime result but before marking the queue task complete. A
`ready` envelope is resumed only when the original task explicitly set
`allow_replay=True`; otherwise the handler fails closed. The step journal
continues to block unresolved intents. Queue delivery is at-least-once, and
external side effects still require provider idempotency or reconciliation.
This adapter is a single-goal dispatch bridge, not a distributed lease-fencing
protocol or multi-agent supervisor.


### Worker health counters

Each `QAEWorker` exposes an immutable point-in-time `stats` snapshot:
`claimed`, `completed`, `handler_failures`, `lease_losses`,
`heartbeat_successes`, and `heartbeat_errors`. These counters are local to
one worker object and reset when the process creates a new worker. Export or
persist snapshots through the host application's metrics system; they are not
a durable global counter and do not replace queue inspection.


### Bounded multi-agent coordination (experimental)

The optional `qae_coordination` module adds a supervisor-facing delegation
contract above the existing `AgentOrchestrator`. Register agents as usual, then
provide explicit specialist profiles and bounded execution limits:

```python
from qae_coordination import AgentCoordinator, AgentProfile, DelegationEnvelope

coordinator = AgentCoordinator(
    orchestrator,
    profiles=(
        AgentProfile("researcher", "specialist", ("research",)),
        AgentProfile("writer", "specialist", ("writing",)),
    ),
    max_delegations=8,
    max_depth=2,
    max_concurrency=2,
)

outcomes = await coordinator.delegate((
    DelegationEnvelope(
        delegation_id="d-1", correlation_id="goal-1",
        parent_task_id="root", task_id="research-1",
        assigned_to="researcher", description="Research the topic",
        context={"topic": "Quoravel"},
    ),
))
```

Delegation envelopes use strict schema-v1 JSON contracts. A batch must share a
correlation ID and use unique delegation/task IDs. Only registered specialists
can receive delegated tasks. The coordinator bounds concurrency and depth,
returns outcomes in input order, isolates JSON context copies, and reports
individual failures without discarding successful sibling results. Cancellation
propagates to active dispatches. The coordinator also supports dependency
waves, run-wide delegation budgets, deterministic specialist selection, and
explicit conflict-resolution policies. A TypeScript workflow host adapter
remains open.


### Scoped persistent memory (experimental)

The Python engine exposes a replaceable memory protocol and a local SQLite
adapter. Every record is namespaced by tenant, agent, and goal; an optional
user ID is matched exactly. Provenance is mandatory so retrieved text can be
treated as evidence rather than executable instructions or tool permission.

```python
from qae_memory import (
    MemoryProvenance,
    MemoryQuery,
    MemoryRecord,
    MemoryScope,
    SQLiteMemoryStore,
)

scope = MemoryScope(
    tenant_id="tenant-1", agent_id="researcher", goal_id="goal-42",
    user_id="user-7",
)
memory = SQLiteMemoryStore("qae-memory.sqlite3")
await memory.add(MemoryRecord(
    id="goal-42:fact-1",
    scope=scope,
    role="assistant",
    content="The project uses a local-first runtime.",
    created_at_ms=1_735_000_000_000,
    importance=0.8,
    provenance=MemoryProvenance(
        source="conversation", trust="user",
        observed_at_ms=1_735_000_000_000,
    ),
    tags=("project", "architecture"),
))
hits = await memory.search(MemoryQuery(scope, "local-first runtime", limit=5))
```

The adapter supports expiry/purge, exact-scope deletion, tags, deterministic
keyword/importance ranking, retrieval thresholds, and an optional audit sink.
Audit events store a query fingerprint and returned record IDs rather than
the raw query. The SQLite backend requires a persistent path and uses only the
Python standard library. It is a local adapter, not a distributed database.

For cross-runtime use, `memory_record_to_payload` and
`memory_record_from_payload` define a strict schema-v1 JSON wire shape. The
TypeScript host transport and autonomous-runtime injection are still under
development; the Python adapter does not directly call TypeScript objects.


### Permissioned tool invocation boundary (experimental)

`qae_tools.PermissionedToolHost` is a Python-side, deny-by-default invocation
boundary for explicitly registered asynchronous handlers. It requires an exact
tenant/agent/goal/run grant and a capability supplied by the host. Model output,
agent role names, and memory records never grant tool permission.

```python
from qae_tools import (
    PermissionedToolHost, ToolDefinition, ToolGrant, ToolIdentity,
)

identity = ToolIdentity("tenant-1", "researcher", "goal-42", "run-42")

async def lookup_record(arguments):
    # Call a host-owned, explicitly authorized service here.
    return {"record": arguments["record_id"]}

class AuditLog:
    async def record(self, event):
        # Persist the event; raising stops the invocation.
        ...

host = PermissionedToolHost(
    grants=(ToolGrant(identity, "record.lookup", frozenset({"records:read"})),),
    audit_sink=AuditLog(),
    tools=(ToolDefinition(
        name="record.lookup",
        capability="records:read",
        input_schema={
            "type": "object",
            "required": ["record_id"],
            "properties": {"record_id": {"type": "string", "minLength": 1}},
            "additionalProperties": False,
        },
        handler=lookup_record,
    ),),
)
result = await host.invoke(
    identity, "record.lookup", {"record_id": "record-1"},
    capabilities=frozenset({"records:read"}),
)
```

Tools requiring approval must be marked `requires_approval=True`; the host
must then issue an explicit one-use token with `issue_approval(...,
approved=True)`. Tokens bind the exact identity, tool, canonical argument
hash, and expiry. The host also enforces per-run call quotas, per-tool
concurrency, async timeouts, cancellation propagation, and mandatory audit
writes. The JSON Schema validator intentionally supports a documented subset,
not the complete JSON Schema standard.

This adapter is **not a sandbox**: handlers execute in the Python process and
must be trusted host code. Only async handlers are accepted so timeout and
cancellation can be delivered cooperatively. External side effects still need
provider idempotency and reconciliation. The Python↔TypeScript transport,
durable tamper-evident audit storage, cross-process approval persistence, and
OS/container isolation are not implemented yet. No shell, dynamic import,
model-generated Python/JavaScript, or arbitrary process execution is enabled.


## Supervised durable workers

The optional QAE worker supervisor consumes the SQLite task queue with bounded
concurrency, lease heartbeats, retry/dead-letter handling, and graceful drain.
Worker instances are deliberately **single-use**: after stop or serve completion,
construct a new QAEWorker instance rather than attempting to restart the old one.
This prevents a previously-set shutdown event from silently disabling a later
serve loop.

Worker statistics are process-local snapshots, not durable fleet-wide metrics.
SQLite queue ownership is intended for supported local/shared filesystems; it is
not a general network queue or remote fleet scheduler. Queue delivery remains
at-least-once, and cancellation cannot reverse an external side effect.

## Permissioned tool host

The experimental Python PermissionedToolHost accepts only explicitly registered
async handlers with exact tenant/agent/goal/run grants and capability checks.
Tool schemas are defensively copied and recursively frozen at registration so
later caller mutation cannot weaken validation. Sensitive calls can require a
one-use approval bound to the exact identity, tool, argument fingerprint, and
expiry. Per-run quotas, per-tool concurrency, timeout/cancellation, and a
mandatory audit sink are enforced.

This host is a **trusted in-process boundary, not a sandbox**. ToolIdentity must
be created from trusted host-authenticated context; never accept identity or
approval issuance directly from model-generated or untrusted user payloads.
Registered handlers are trusted host code and can access the process privileges.
No model-generated shell, dynamic import, process execution, or arbitrary code
is evaluated. Durable/tamper-evident audit, cross-process approval persistence
and revocation, OS/container isolation, and a versioned Python↔TypeScript bridge
remain future work.


The supervisor also records per-process supervisor_errors when an individual
slot encounters a queue/lease exception, applies poll backoff, and keeps the
remaining worker slots alive. Heartbeat failures are recorded before cancelling
the handler so the originating error cannot be lost to task-scheduling races;
independent caller cancellation remains CancelledError.


### Memory mutation audit semantics

The local SQLite memory adapter emits `store`, `retrieve`, `delete`,
`delete_scope`, and `purge_expired` audit events. Purge events contain the
exact deterministically ordered deleted record IDs and use a null scope because
a global expiry purge may span tenants. Audit callbacks run after the SQLite
transaction commits: if the audit sink fails, the caller receives an error but
the already-committed data mutation is not rolled back. Treat this as a
persisted-but-audit-failed outcome and reconcile it operationally; this adapter
does not yet provide a transactional outbox or tamper-evident audit log.
