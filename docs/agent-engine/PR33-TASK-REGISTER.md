# PR #33 — Task Register and Mini Notes

This is the operational task ledger for [Quoravel Agent Engine PR #33](../AGENT-ENGINE-PR33.md). Update this file during work, not only at phase completion.

## Per-task documents

Each phase has a separate living document with prior work, PR33 changes, remaining work, acceptance criteria, and a mini note. Update the relevant file whenever that task changes.

| Task | Document |
|---|---|
| 00 — Repository audit | [00-repository-audit.md](pr33/tasks/00-repository-audit.md) |
| 01 — Autonomous core | [01-autonomous-core.md](pr33/tasks/01-autonomous-core.md) |
| 02 — Multi-agent coordination | [02-multi-agent-coordination.md](pr33/tasks/02-multi-agent-coordination.md) |
| 03 — Persistent memory | [03-persistent-memory.md](pr33/tasks/03-persistent-memory.md) |
| 04 — Permissioned tools | [04-permissioned-tools.md](pr33/tasks/04-permissioned-tools.md) |
| 05 — Durable execution | [05-durable-execution.md](pr33/tasks/05-durable-execution.md) |
| 06 — Rust runtime | [06-rust-runtime.md](pr33/tasks/06-rust-runtime.md) |
| 07 — GPU backend | [07-gpu-backend.md](pr33/tasks/07-gpu-backend.md) |
| 08 — Model training/inference | [08-model-training-inference.md](pr33/tasks/08-model-training-inference.md) |
| 09 — Observability/integration | [09-observability-integration.md](pr33/tasks/09-observability-integration.md) |

## Status vocabulary

- `NOT_STARTED`: not yet investigated or implemented.
- `AUDITING`: collecting repository evidence.
- `IN_PROGRESS`: implementation underway.
- `BLOCKED`: waiting on a dependency/decision; explain why.
- `VERIFIED`: implementation and acceptance tests passed.
- `DEFERRED`: intentionally postponed with rationale.

Do not mark a task VERIFIED based only on files existing or CI starting. Record the exact test/benchmark evidence.

## Previously completed before PR #33

| Area | Work already present | Owner/source boundary | PR #33 action |
|---|---|---|---|
| QAE contracts | AgentSpec, AgentTask, AgentResult, ModelProvider, StreamingModelProvider | PR28 / `agent-engine/qae.py` | Reuse and extend compatibly |
| Runtime | AgentRuntime, in-process AgentOrchestrator, ModelRouter | PR28 | Add autonomous controller around existing runtime |
| Providers | OllamaProvider and NativeModelProvider | PR28 | Preserve provider-agnostic operation |
| HTTP | Chat-completions endpoint and SSE streaming | PR28 | Extend only when an autonomous API contract is proven necessary |
| Native model | CPU Transformer, tensor/autograd/layers, tokenizers | PR28 | Do not recreate; improve in place only when justified |
| Training | Causal LM training, SGD, JSONL dataset, deterministic resume | PR28 | Add optimizer/features as an extension |
| Artifacts | Checkpoints and local model registry | PR28 | Extend versioned metadata/provenance carefully |
| Inference | KV cache, `generate_batch`, `ContinuousBatchGenerator`, fused QKV/compact attention/batched attention paths, benchmarks | PR28 | Profile and accelerate existing paths; continuous scheduler remains per-sequence |
| AI packages | `ai-core`, `ai-memory`, `ai-tools`, `ai-workflows`, `ai-rag`, `ai-vector-stores`, `ai-evaluation`, `ai-prompts`, `ai-models`, `ai-connectors`, `guardrails`, `embeddings`; observability primitives are `telemetry` and `tracing` | PR30 | Consume via adapters; do not reimplement |
| Website starters | Starter/generator ecosystem work remains in active PR31 | PR31 | Isolate; no PR31 file ownership |

## Task 0 — Repository audit and baseline

**Status:** VERIFIED — baseline inventory, public API, package boundary map, full CI matrix, Ruff, and benchmark smoke evidence recorded. Detailed per-file review continues as needed.

**Already done before PR33**
- Reviewed current Agent Engine README and key source entry points.
- Recorded documented CPU-reference limitations and existing generation/attention optimizations.
- Confirmed documented QAE flow currently performs one provider completion per task.
- Recorded PR28/PR30/PR31 boundaries.

**To do**
- [x] Enumerate every file under `agent-engine/`, including tests, benchmarks, scripts, and packaging (20 Python source modules, 19 test files, 2 benchmark scripts, README, pyproject, gitignore; current PR adds one module and one test file).
- [ ] Continue targeted line-by-line review of remaining implementation/test details; critical public/runtime/model/optimizer/HTTP/benchmark paths have been reviewed and the full suite passes.
- [x] Inspect first adapter contracts: `@quoravel/ai-core`/`QAEProvider`, `@quoravel/ai-memory`, `@quoravel/ai-tools`, `@quoravel/guardrails`, `@quoravel/ai-evaluation`, `@quoravel/telemetry`, and `@quoravel/tracing`.
- [x] Map initial contracts for workflows, prompts, models, RAG, vector stores, embeddings, connectors, telemetry, and tracing.
- [ ] Define and test the Python↔TypeScript transport/host bridge; keep this as an explicit integration decision.
- [x] Record initial public import paths: top-level `qae.py`, `qae_http.py`, and `quoravel_model` package; preserve these paths.
- [x] Inventory Agent Engine CI workflow: Python 3.11/3.12/3.13 on Ubuntu and Windows; attention benchmark smoke only Ubuntu/Python 3.13; dev dependencies pytest, pytest-asyncio, ruff; no mandatory runtime dependencies.
- [x] Baseline Agent Engine CI: all six Python 3.11/3.12/3.13 × Ubuntu/Windows jobs passed (224 pytest items, Ruff clean). The autonomous slice now also passes all six jobs with 237 pytest items and Ruff clean (run 52047414377).
- [x] Attention and generation benchmark smoke checks passed on Ubuntu/Python 3.13; combined JSON artifact uploaded (run 52047414377, artifact 17950817562).
- [x] File ownership/overlap matrix: PR33 changes are limited to `.github/workflows/agent-engine.yml`, `agent-engine/**`, and `docs/**`; no `packages/**`, website starter, or generator files are changed. PR28/PR30 implementation files remain untouched.

**Mini note**
> Context: QAE has a provider/runtime foundation. Finding: one-shot dispatch was not an autonomous loop; PR30 owns many reusable TypeScript capabilities. Decision: baseline tests, package boundaries, and benchmarks are now verified before extending the runtime. Next: continue targeted review while implementing the remaining autonomous safety/state features.

**Evidence to record:** file paths, test commands/results, benchmark JSON, commit SHA, Python/platform details.

**Test inventory:** Before PR33 there were 19 test files and 200 explicit test functions; the baseline CI collected 224 pytest items due to parametrization. PR33 now has 20 test files, 215 explicit test functions, and 237 collected pytest items per CI job. The benchmark helper tests cover cached-vs-full-prefix equivalence and nearest-rank percentile behavior; autonomous tests cover planning, DAG validation, re-planning, failure/dependency handling, budgets, cancellation, approval, timeouts, strict JSON, and orchestrator compatibility.

**Findings already confirmed:**
- QAE exposes `AgentRuntime.run()` as one provider completion; `AgentOrchestrator` registers agents and dispatches one task, but does not delegate, plan multi-step goals, or maintain an autonomous loop.
- `pyproject.toml` originally described the distribution as an “autonomous multi-agent runtime”; PR33 corrected it to describe the provider-agnostic agent runtime and native model research engine accurately.
- `clip_grad_norm_` already exists and `train_language_model` already accepts/uses optional `max_grad_norm`; do not implement gradient clipping again.
- `generate_batch`, `ContinuousBatchGenerator`, KV cache, fused Q/K/V projection, compact causal attention storage, and batched attention paths already exist. The continuous scheduler still processes each sequence separately; do not describe it as fused high-throughput serving.
- Checkpoint and artifact formats currently serialize SGD configuration/state only; Adam/AdamW requires optimizer-state format work, not merely adding an optimizer class.
- The Agent Engine workflow runs on changes under `agent-engine/**`; this initial docs-only PR commit therefore does not trigger that Python workflow. The repository-wide CI workflow is the one running for this commit.

## Task 1 — Autonomous Agent Core

**Status:** IN_PROGRESS — first bounded execution slice implemented and verified by all six Python CI jobs; broader Phase 1 capabilities remain open.

**Already done before PR33**
- AgentSpec/AgentTask/AgentResult and AgentRuntime can represent and dispatch a task.
- ModelProvider and ModelRouter provide model abstraction.
- Existing runtime performs a single completion; no verified autonomous control loop is documented.

**Completed in the first Phase 1 slice**
- [x] Added `GoalSpec`, `PlanStep`, `ExecutionPlan`, and `GoalEvaluation` contracts in `qae_autonomous.py`.
- [x] Added strict JSON `ModelPlanGenerator` and `ModelGoalEvaluator` using the existing ModelProvider contract.
- [x] Added `OrchestratorStepExecutor` that reuses the existing AgentOrchestrator.
- [x] Added dependency validation/topological ordering, iteration/step/time budgets, cancellation, optional approval callback, and event callbacks.
- [x] Fixed cancellation-before-start coroutine cleanup after CI exposed an unawaited-coroutine warning; added active-operation cancellation coverage.
- [x] Added tests for DAG validation, multi-step completion, re-planning, failed dependencies, budgets, approval, cancellation, timeout, JSON validation, provider-timeout classification, and orchestrator compatibility.
- [x] Verified 237 pytest items and Ruff across Python 3.11/3.12/3.13 on Ubuntu and Windows.

**To do**
- [ ] Add broader state-machine/property tests and provider integration tests.
- [ ] Add versioned plan/task-step schema and migration tests.
- [x] Implement dependency-aware planner and plan validation.
- [x] Implement bounded Observe → Plan → Act → Evaluate loop.
- [x] Add iteration/step/time budgets, stop conditions, and cancellation.
- [x] Add optional approval callback before each step; durable pause/resume remains open.
- [x] Re-plan when evaluator reports incomplete; bounded retries and repeated-failure detection remain open.
- [x] Emit lightweight plan/step/goal event callbacks; integrate full telemetry/tracing in Phase 9.
- [x] Add a configurable repeated-failure circuit breaker (default 2 consecutive identical failed-step/error signatures) and regression tests; automatic retries intentionally remain disabled pending idempotency guarantees.
- [x] Test compatibility by dispatching through the existing AgentOrchestrator/AgentRuntime without changing the one-shot API.

**Acceptance**
- Multi-step tasks can finish; impossible tasks terminate with explicit reason.
- Infinite loops and runaway retries are prevented.
- Cancellation and approval gates work.
- Existing one-shot API behavior remains compatible.

**Mini note**
> Context: one-shot runtime exists. Finding: autonomous planning/action lifecycle was missing. Decision: add a separate `qae_autonomous.py` layer with strict JSON plan validation and reuse existing providers/orchestrator. Next: expand retries/repeated-failure handling, versioned state, pause/resume, and host bridge integration.

## Task 2 — Multi-Agent Coordination

**Status:** IN_PROGRESS — bounded delegation, deadlines, and capability-aware routing verified; dependency waves and run-wide budget implemented, pending fresh CI.

**Already done before PR33**
- In-process AgentOrchestrator can register and dispatch agents.
- No verified supervisor/delegation/shared-message protocol is documented.

**To do**
- [x] Define supervisor and specialist agent contracts.
- [x] Add delegation envelope, correlation IDs, ownership and status.
- [x] Add scoped JSON context copies per specialist.
- [x] Add bounded parallel dispatch with stable result ordering.
- [x] Add dependency graph validation and execution waves (fresh CI pending).
- [x] Add concurrency, batch-size, and delegation-depth limits.
- [x] Add per-delegation timeout and cancellation propagation; conflict resolution and synthesis remain open.
- [ ] Test partial failures, retries, and duplicate delegation prevention.

**Acceptance**
- Delegated work is attributable and bounded.
- Conflicts and partial failures are visible and recoverable.
- No unbounded agent spawning or recursive delegation.

**Mini note**
> Context: registry/dispatcher exists. Decision: build coordination above it, not a replacement orchestrator. Next: protocol and failure-mode tests.

## Task 3 — Persistent Memory Adapters

**Status:** NOT_STARTED

**Already done before PR33**
- PR30 provides AI memory and related ecosystem packages.
- QAE persistent agent memory is documented as not implemented.

**To do**
- [ ] Define Python memory protocol and namespace/tenant isolation.
- [ ] Map memory operations to existing PR30 package/service contracts.
- [ ] Add adapter(s), serialization and error semantics.
- [ ] Add provenance, relevance thresholds, retention and stale-data handling.
- [ ] Add deterministic in-memory test adapter only.
- [ ] Test restart/retrieval, isolation, malformed records, and unavailable backend.

**Acceptance**
- QAE can use existing memory capabilities without owning duplicate storage/retrieval internals.
- Agent memory is scoped and auditable.

**Mini note**
> Context: package ecosystem already owns memory capabilities. Decision: QAE owns orchestration interface, PR30 owns package internals. Next: inspect exact package contracts before adapter design.

## Task 4 — Permissioned Tools and Sandbox

**Status:** IN_PROGRESS — Python deny-by-default invocation boundary and adversarial tests added; TypeScript transport, durable audit, and isolated execution remain open.

**Already done before PR33**
- PR30 includes AI tools and guardrails packages.
- QAE explicitly does not execute arbitrary model-generated shell/code; no permissioned tool runtime is documented.

**To do**
- [x] Define Python-side tool invocation contracts and explicit registered-handler adapter; versioned cross-runtime transport remains open.
- [x] Add bounded JSON Schema subset validation for input/output; full JSON Schema compatibility is not claimed.
- [x] Add exact tenant/agent/goal/run grants, capability checks, and deny-by-default behavior.
- [ ] Add quotas, timeout, cancellation, bounded retries and idempotency metadata.
- [ ] Add human approval for sensitive actions.
- [ ] Add audit trail and secret redaction.
- [ ] Define isolated execution boundary; threat-model filesystem/network/process access.
- [ ] Add denial, malformed-input, timeout, escape-attempt and audit tests.

**Acceptance**
- No raw model-generated command is executed directly.
- Denied operations cannot reach tool implementation.
- Risky operations pause for approval.
- Tool calls are traceable.

**Mini note**
> Context: safe no-shell baseline exists. Decision: preserve deny-by-default and introduce mediated tools, never unrestricted execution. Next: threat model and policy contract.

## Task 5 — Durable Execution and Recovery

**Status:** IN_PROGRESS — checkpoint and run-envelope persistence adapters implemented; latest head CI verification pending. Runtime resume/worker durability remain open.

**Already done before PR33**
- Orchestration is in-process; durable queue/persistent agent state are not documented.
- `@quoravel/ai-workflows` provides in-process checkpoint/resume, not distributed worker leases.

**Completed in PR33**
- [x] Versioned `AutonomousCheckpoint` schema v1 with strict JSON parsing and round-trip tests.
- [x] Replaceable `CheckpointStore` protocol.
- [x] Standard-library `SQLiteCheckpointStore` with async thread offloading and optimistic revision checks.
- [x] Persistence across independent store instances, stale revision conflict, delete, and invalid-input tests.
- [x] CI verified for checkpoint persistence: Agent Engine 6/6, repository CI 9/9, staging smoke passed (runs 52070479894, 52070479951, 52070479893).
- [x] Added strict `AutonomousRunEnvelope` schema v1 and separate `RunEnvelopeStore` / `SQLiteRunEnvelopeStore` persistence with optimistic revisions.
- [ ] Verify new run-envelope persistence on the full Python matrix, repository CI, and staging smoke.

**To do**
- [ ] Define migration policy and compatibility tests before changing checkpoint fields.
- [ ] Include sufficient goal/budget/approval state in a resumable run envelope.
- [ ] Wire checkpoint writes/loads into safe runtime iteration boundaries.
- [ ] Implement restart/resume without replaying completed side effects.
- [ ] Define worker leases/ownership and queue adapter only where needed.
- [ ] Add idempotency keys, retry/dead-letter policy, and fault-injection tests.
- [ ] Verify cancellation and cleanup after process interruption.

**Acceptance**
- Restart can resume eligible tasks from a persisted checkpoint.
- Stale writers cannot silently overwrite newer state.
- Duplicate side effects are prevented or explicitly reconciled.
- Storage and queue backends remain replaceable.

**Mini note**
> Context: schema v1 existed only as JSON. Finding: a store is needed before runtime recovery, but it must not block the event loop or lose concurrent updates. Decision: standard-library SQLite adapter with optimistic revisions; no queue/lease claims. Next: runtime checkpoint boundaries and resumable envelope design.
## Task 6 — Rust Runtime Acceleration

**Status:** NOT_STARTED

**Already done before PR33**
- Python CPU reference implementation and benchmark scripts exist.
- No Rust runtime backend is documented.

**To do**
- [ ] Use Phase 0 profiling to select one hot path.
- [ ] Define Python/Rust API and fallback semantics.
- [ ] Prototype one isolated Rust extension (PyO3/maturin candidate).
- [ ] Add parity tests and platform packaging checks.
- [ ] Compare performance on same host/configuration.
- [ ] Expand only if measured gain justifies maintenance cost.

**Acceptance**
- Python-only install remains fully functional.
- Rust extension is optional and behaviorally equivalent for supported operations.
- Measured gain and tradeoffs are documented.

**Mini note**
> Context: hybrid choice approved. Decision: profile before porting; do not rewrite QAE in Rust. Next: baseline and hot-path selection.

## Task 7 — GPU Backend (parallel track)

**Status:** NOT_STARTED

**Already done before PR33**
- CPU model and KV cache foundations exist.
- No GPU/native optimized kernels are documented.

**To do**
- [ ] Define device/backend contract while retaining CPU reference.
- [ ] Implement optional GPU discovery and resource lifecycle.
- [ ] Add CPU/GPU transfer and error/fallback handling.
- [ ] Prototype matrix multiplication and attention kernels.
- [ ] Add QKV/KV-cache/batched inference incrementally.
- [ ] Add numerical parity and memory lifecycle tests.
- [ ] Add optional hardware CI; never make CPU CI depend on GPU.
- [ ] Record actual device, driver, precision, workload and timings.

**Acceptance**
- CPU-only path works with no CUDA install.
- GPU errors fail safely or fall back according to documented policy.
- Numerical tolerances and benchmark results are recorded.

**Mini note**
> Context: GPU parallel development approved. Decision: optional backend with CPU as reference. Next: contract and correctness tests before kernel expansion.

## Task 8 — Model Training and Inference Improvements

**Status:** NOT_STARTED

**Already done before PR33**
- Native Transformer, tokenizers, causal LM training, SGD, JSONL data, resume/checkpoint, KV cache and generation benchmarks exist.

**To do**
- [ ] Audit optimizer/checkpoint extension points.
- [ ] Add Adam/AdamW and optimizer-state serialization.
- [ ] Evaluate gradient clipping, dropout, initialization.
- [ ] Improve instruction-tuning/evaluation datasets and reproducibility.
- [ ] Add mixed precision/quantization only with backend parity.
- [ ] Improve chat template and artifact provenance.
- [ ] Consider speculative decoding/paged KV/distributed training only after evidence.

**Acceptance**
- Training resume is reproducible with optimizer state.
- Quality and speed comparisons are documented.
- No second Transformer stack is introduced.

**Mini note**
> Context: model training is early but real. Decision: extend existing model/checkpoint stack. Next: audit optimizer and checkpoint tests before adding optimizer state.

## Task 9 — Observability, Evaluation, Integration

**Status:** NOT_STARTED

**Already done before PR33**
- PR30 provides `@quoravel/telemetry`, `@quoravel/tracing`, `@quoravel/ai-evaluation`, and the testing package.
- QAE HTTP endpoint and TypeScript `QAEProvider` integration exist; the adapter currently declares streaming/tools/embeddings unsupported even though the Python server has SSE.

**To do**
- [ ] Define trace/event schema for goals, steps, delegation, tools, memory and backend.
- [ ] Add task success, latency, token, memory, failure and policy metrics.
- [ ] Add adapters to `@quoravel/telemetry`, `@quoravel/tracing`, `@quoravel/ai-evaluation`, and the existing testing package.
- [ ] Add regression and agent task evaluation suites.
- [ ] Document stable TypeScript/Python integration contract.
- [ ] Add end-to-end example without taking over PR31 starter files.
- [ ] Document operations, security, CPU-only and optional accelerator setup.

**Acceptance**
- An autonomous run can be inspected end-to-end.
- Metrics are attributable and do not expose secrets.
- Integration reuses PR30 packages and stable framework interfaces.

**Mini note**
 > Context: TypeScript ecosystem packages own telemetry/tracing/evaluation. Finding: Python cannot call their in-process APIs directly, and QAEProvider currently disables streaming/tools. Decision: define a narrow transport bridge and event contract; do not clone package internals. Next: finish API map and select the host/transport boundary.

## Living findings log

Append new entries; do not silently rewrite history.

| Date | Finding | Evidence | Impact | Decision / follow-up |
|---|---|---|---|---|
| 2026-12-27 | Current QAE dispatches one provider completion per task; no autonomous goal loop or delegation implementation was found in the inventoried source tree. | `agent-engine/qae.py`, `agent-engine/tests/test_qae.py`, repository tree at baseline `5c1318d...` | Autonomous loop and real delegation are new scope. | Phase 1 wraps existing runtime; complete line-by-line tests review in Task 0. |
| 2026-12-27 | Initial inventory contains 20 Python source modules, 19 test files, and 2 benchmark scripts. | Recursive Git tree for `main` baseline `5c1318d...` | Defines Phase 0 audit surface. | Complete per-file source/test review and record gaps. |
| 2026-12-27 | Python CI matrix covers 3.11/3.12/3.13 on Ubuntu/Windows; attention benchmark smoke only runs Ubuntu 3.13. | `.github/workflows/agent-engine.yml` | Baseline portability coverage exists; performance evidence is limited. | Preserve matrix; expand benchmark capture only when stable and useful. |
| 2026-12-27 | Gradient clipping is already implemented and wired into language-model training as optional `max_grad_norm`. | `quoravel_model/optim.py`, `quoravel_model/lm_training.py` | Prevents duplicate implementation. | Keep as existing capability; add tests only if gaps found. |
| 2026-12-27 | Existing inference/attention optimizations include KV cache, batch generation, continuous scheduler, fused QKV, compact attention storage, and batched attention; scheduler still processes sequences independently. | `quoravel_model/generation.py`, `batching.py`, `attention.py`, `benchmarks/benchmark_generation.py`, `benchmark_attention.py` | Acceleration work must target measured bottlenecks, not recreate existing features. | Phase 0 benchmark and Phase 6/7 profiling. |
| 2026-12-27 | Checkpoint/artifact optimizer support is SGD-only even though training supports gradient clipping. | `quoravel_model/checkpoint.py`, `artifact.py`, `optim.py` | Adam/AdamW requires optimizer-state checkpoint evolution. | Add optimizer config/state versioning in Phase 8. |
| 2026-12-27 | Package metadata called the distribution an “autonomous multi-agent runtime”, while current runtime docs/source expose one-shot dispatch. | `agent-engine/pyproject.toml`, `README.md`, `qae.py` | Metadata overstated delivered capability. | Corrected description in PR33 Phase 0 metadata cleanup. |
| 2026-12-27 | Agent Engine CI is path-filtered to `agent-engine/**`; documentation-only PR33 commits do not trigger this Python workflow. | `.github/workflows/agent-engine.yml`, PR33 changed paths | Python CI runs when Agent Engine files change; doc-only changes rely on general CI. | Ensure implementation commits touch Agent Engine paths and inspect Python workflow result. |
| 2026-12-27 | Baseline Agent Engine CI passed all six Python/OS matrix jobs; each run collected 222 pytest items and Ruff passed. | GitHub Actions run `52046100289` | Existing baseline is green across supported CI targets. | Keep this as the pre-feature regression baseline. |
| 2026-12-27 | `test_benchmark_generation.py` previously contained only a docstring and no tests; generation benchmark was not part of CI. | `agent-engine/tests/test_benchmark_generation.py`, `.github/workflows/agent-engine.yml` | Generation reference helper had no dedicated unit coverage or automated smoke run. | Added two helper tests and a Python 3.13 Ubuntu benchmark smoke; await CI result. |
| 2026-12-27 | TypeScript `QAEProvider` advertises streaming/tools/embeddings as unsupported while Python QAE HTTP has a streaming endpoint. | `packages/ai-core/src/qae-provider.ts`, `qae_http.py` | Framework adapter does not expose all server capabilities. | Decide whether to extend provider streaming contract during Phase 9; tool/embedding capabilities remain separate. |
| 2026-12-27 | `ai-memory` provides scoped keyword search and a persistence adapter; `ai-tools` provides authorization callback, validation, timeout, cancellation, and audit. | `packages/ai-memory/src/index.ts`, `packages/ai-tools/src/index.ts` | PR33 can consume mature contracts, but Python↔TypeScript bridge is required. | Define transport boundary and preserve package ownership. |
| 2026-12-27 | Permission strings in `ai-tools` are descriptive metadata; actual allow/deny is enforced by the registry `authorize` callback. | `packages/ai-tools/README.md`, `src/index.ts` | Security design must not treat a declared permission label as enforcement by itself. | Bridge must pass policy context and fail closed on missing authorization. |
| 2026-12-27 | Observability packages in current main tree are `@quoravel/telemetry` and `@quoravel/tracing`; no `@quoravel/ai-observability` package directory was found. | Recursive main tree; `packages/telemetry`, `packages/tracing` | Earlier package naming assumption was inaccurate. | Use actual telemetry/tracing package APIs in Phase 9. |
| 2026-12-27 | Checkpoint schema v1 now has a standard-library SQLite persistence adapter with optimistic revisions, but runtime resume, leases, and durable queue semantics remain absent. | `agent-engine/qae_autonomous.py`, `agent-engine/tests/test_autonomous.py`; CI runs 52066735587, 52066735605, 52066735585 | Checkpoint records can survive process restart and reject stale writes; this is not an end-to-end resumable agent or exactly-once executor. | Wire safe runtime checkpoint boundaries and resumable run envelope before adding leases/retries. |
| 2026-12-27 | `@quoravel/ai-workflows` already implements dependency-aware DAG execution, retry, timeout, cancellation, checkpoint, and resume in-process. | `packages/ai-workflows/README.md`, `src/index.ts` | Generic workflow execution must not be rebuilt inside PR33. | QAE owns autonomous goal reasoning; reuse workflows through host adapter where available. |
| 2026-12-27 | `@quoravel/ai-tools` has optional authorization and best-effort audit; timeout/cancellation is cooperative and handlers run in-process without sandbox isolation. | `packages/ai-tools/README.md`, `src/index.ts` | Tool bridge requires fail-closed authorization, reliable audit, and separate sandbox boundary. | Phase 4 security design must not assume the registry itself isolates code. |
| 2026-12-27 | Memory package is scoped keyword retrieval with explicit persistence adapter; embeddings/vector store/RAG are separate packages. | `packages/ai-memory/src/index.ts`, `packages/embeddings/src/index.ts`, `packages/ai-vector-stores/src/index.ts`, `packages/ai-rag/src/index.ts` | Avoid claiming semantic memory from ai-memory alone. | Compose memory and RAG adapters according to task need. |
| 2026-12-27 | QAEProvider declares streaming/tools/embeddings unsupported; QAE HTTP server has SSE, but rejects tool-role chat messages. | `packages/ai-core/src/qae-provider.ts`, `packages/ai-core/src/index.ts`, `agent-engine/qae_http.py` | TypeScript integration does not expose every Python HTTP capability. | Extend streaming contract in integration phase; keep tools as separate bridge. |
| 2026-12-27 | Prompt, model, RAG, connector, telemetry, and tracing contracts are already present in their owning packages. | `packages/ai-prompts`, `ai-models`, `ai-rag`, `ai-connectors`, `telemetry`, `tracing` | PR33 should not recreate these facilities. | Consume via a versioned cross-runtime bridge. |
| 2026-12-27 | Native model is a pure-Python CPU reference; no GPU/native optimized kernels documented. | `agent-engine/README.md` current main | GPU work is new and must remain optional. | Phase 7 backend abstraction and parity tests. |
| 2026-12-27 | PR28 and PR30 foundations are already merged; PR31 remains open Draft. | Repository PR listing | High duplication/overlap risk. | Keep PR33 in dedicated branch and scope; adapters only. |

## Decision / change log

| Date | Decision | Reason |
|---|---|---|
| 2026-12-27 | Hybrid: Python + Rust + C++/CUDA + TypeScript integration | Owner decision |
| 2026-12-27 | Autonomous-first | Owner decision |
| 2026-12-27 | CPU and GPU work in parallel; GPU optional | Owner decision |
| 2026-12-27 | Target six cohesive implementation commits after planning | Minimize commit noise while preserving reviewability |
| 2026-12-27 | No PR merge without explicit owner approval | Repository workflow preference |

## Current progress snapshot

- Planning documents created: 2.
- Current inventory: 21 Python source modules, 20 test files, and 2 benchmark scripts; 215 explicit test functions and 237 pytest items collected per CI job.
- Static review: core runtime, HTTP adapter, optimizer/training, checkpoint/artifact, Transformer/attention, benchmark entry points, and PR30 adapter contracts.
- Phase 0 metadata cleanup: corrected package description so it no longer claims autonomous multi-agent functionality before implementation.
- Runtime implementation tasks verified: bounded autonomous execution slice passes all six Python CI jobs; broader Phase 1 work remains.
- Phase 0 baseline audit: verified; baseline six-job matrix passed with 224 pytest items/job, Ruff clean, and attention + generation benchmark smoke passed. Current Phase 1 slice passes six jobs with 237 pytest items/job and Ruff clean. Cross-runtime bridge design remains open.
- Phase 1 autonomous loop: first bounded slice verified; additional safety, state, recovery, and host integration remain.
- Rust backend: pending.
- GPU backend: pending.
- PR33 now includes the first bounded autonomous runtime slice in `agent-engine/qae_autonomous.py`; no external tool execution, persistent memory, durable queue, Rust, or GPU backend is claimed yet.
- PR33 includes the roadmap, task register, benchmark CI improvement, corrected package metadata, and first autonomous runtime implementation. No external tool execution, persistent memory, durable queue, Rust extension, or GPU kernel is claimed.


## Process log — 2026-12-27 (Phase 1 hardening)

- Previous head 2977b5342c7b4a5b969c83bcae7852979587a2f8: Agent Engine Python CI, repository CI, and staging smoke all completed successfully.
- Finding: replanning after failure had no repeated-failure circuit breaker. Blind automatic retries are unsafe until executor side effects have idempotency guarantees.
- Implemented: configurable repeated-failure detection in qae_autonomous.py; default threshold is two consecutive iterations with the same failed step IDs and error text. It emits repeated_failure_detected and terminates with failed; a failure-free iteration resets the detector.
- Tests added: repeated failure stops at iteration 2; invalid threshold rejected.
- Safety boundary: this is not an automatic retry feature; no step is re-executed by the detector.
- Pending: versioned state/migrations, idempotency-aware retries, durable pause/resume, token accounting, and Python↔TypeScript host bridge.
- Mini note: Context → bounded replanning loop; Finding → identical failures could repeat until budget exhaustion; Decision → fail fast without replaying side effects; Next → design retry only with idempotency; Evidence → new autonomous regression tests.


## Process log — 2026-12-27 (Checkpoint schema v1)

- **Verified prior head:** b49c342435c4274a1b5d864dcb0e7ab78d04e8f2; Agent Engine Python CI (six Python/OS matrix jobs), repository CI, and staging smoke test all succeeded.
- **Finding:** autonomous run state existed only in local variables, so a persistence adapter would otherwise have no stable, versioned payload.
- **Implemented:** `AutonomousCheckpoint` schema v1 captures iteration-boundary state and supports deterministic JSON round-trip.
- **Safety/compatibility:** exact-field validation, duplicate-key rejection, explicit version check, bounded integer checks, typed nested structures, and JSON-safe serialization. No implicit migration or untrusted code deserialization.
- **Tests:** round-trip, unknown version, duplicate keys, and inconsistent repeated-failure state.
- **Not yet implemented:** checkpoint writes, storage adapters, migrations, worker leases, and runtime resume.
- **Mini note:** Context → volatile loop state; Finding → no stable snapshot format; Decision → strict versioned schema first; Next → migration and persistence contract; Evidence → new checkpoint tests.


## Process log — 2026-12-27 (Checkpoint validation CI fix)

- **Finding:** all six Agent Engine matrix jobs failed at test_autonomous_checkpoint_rejects_inconsistent_failure_state. Linux reported 241 passed/1 failed; Windows 240 passed/1 failed/1 skipped (the existing symlink privilege test).
- **Evidence:** Agent Engine Python CI run 52063551749.
- **Root cause:** implementation raised 'checkpoint positive failure count requires a signature', while the test required the explicit phrase 'failure signature'.
- **Change:** clarify the diagnostic to say 'requires a failure signature'; retain the strict regression test unchanged.
- **Other workflows:** repository CI run 52063551703 and staging smoke run 52063551704 succeeded on the same head.
- **Next:** rerun all six Python/OS jobs, Ruff, and benchmark smoke. Do not mark checkpoint schema verified until green.
- **Mini note:** Context → schema v1 validation; Finding → diagnostic phrase mismatch; Decision → clarify message, keep test strict; Next → verify full matrix; Evidence → named checkpoint regression test.


## Process log — 2026-12-27 (Ruff CI correction)

- **CI evidence:** Agent Engine Python workflow run 52064546643 failed all six Python 3.11/3.12/3.13 × Ubuntu/Windows jobs at the shared Ruff step.
- **Root cause:** three newly added checkpoint-schema validation expressions in `qae_autonomous.py` exceeded the configured 100-character line limit (E501); checkpoint tests and benchmark smoke had already run before lint and did not report a failure in this run.
- **Correction:** wrap the `_exact_keys` plan/evaluation calls and the step-result type predicate across multiple lines; behavior and validation rules remain unchanged.
- **Other workflows:** repository CI run 52064546565 passed all 9 jobs; staging smoke run 52064546580 passed.
- **Verification:** rerun the complete six-job Python matrix, Ruff, and benchmark smoke on the correction commit. Do not mark schema v1 VERIFIED until all jobs pass.
- **Mini note:** Context → checkpoint schema CI; Finding → three Ruff E501 violations; Decision → formatting-only source correction without weakening lint; Next → rerun matrix; Evidence → run 52064546643, `qae_autonomous.py` lines 340, 365, and 378.


## Process log — 2026-12-27 (Checkpoint CI verification)

- **Verified head:** `51c528c2db2dfdee986c7b06298b9019e7c811ea`.
- **Results:** Agent Engine Python CI run 52066735587 passed all six Python 3.11/3.12/3.13 × Ubuntu/Windows jobs; repository CI run 52066735605 passed all nine jobs; staging smoke run 52066735585 passed.
- **Finding:** the prior Ruff E501 issue was limited to line wrapping in three checkpoint validation expressions.
- **Decision:** retain strict lint and the unchanged validation logic; the correction is verified. Checkpoint schema v1 may now be treated as CI-verified.
- **Next:** add a persistence seam and keep runtime resume explicitly separate until its complete state contract is defined.


## Process log — 2026-12-27 (SQLite checkpoint CI lint correction)

- **Head checked:** `fb5e59ad288e8fa5a60d871433e07c5ccec8014c`.
- **Results:** repository CI run 52068939896 passed 9/9; staging smoke run 52068939892 passed; Agent Engine Python run 52068939902 failed all six matrix jobs at Ruff.
- **Finding:** all six Python jobs completed the test suite with 244 passed before Ruff reported two `I001` import-order violations in `qae_autonomous.py` and `tests/test_autonomous.py`.
- **Change:** reorder the standard-library `pathlib` import and alphabetize the `SQLiteCheckpointStore` test import; no runtime logic or test behavior changed.
- **Next:** rerun the six-job Python matrix, repository CI, and staging smoke on the correction commit before treating SQLite persistence as verified.
- **Mini note:** Context → SQLite adapter CI; Finding → shared lint gate rejected import ordering only; Decision → minimal import-only correction, preserve strict lint; Next → full CI rerun; Evidence → runs 52068939896, 52068939892, 52068939902.

## Process log — 2026-12-27 (follow-up Ruff import-order correction)

- **Head checked:** `822daab50ea2bf3be18d484879fc18e885cd267f`.
- **CI evidence:** Agent Engine Python run `52070030933` failed all six Python/OS jobs at Ruff; each reported one remaining `I001` in `qae_autonomous.py`. The previous correction fixed the test import block but left `dataclasses` and `pathlib` imports reversed.
- **Root cause:** standard-library `from` imports were not fully alphabetized. This is a lint-only issue; no test or runtime failure was reported in these job logs.
- **Correction:** place `from dataclasses import ...` before `from pathlib import Path`; preserve all runtime behavior and strict lint.
- **Verification gate:** rerun the six-job Python matrix, repository CI, and staging smoke on the new head. SQLite persistence remains unverified until all required workflows pass.
- **Mini note:** Context → follow-up import correction; Finding → one residual Ruff I001; Decision → one-line import reorder, no lint suppression; Next → inspect fresh CI; Evidence → run `52070030933`, six jobs.


## Process log — 2026-12-27 (CI verification and resumable envelope contract)

- **Verified head:** 98b38f0c149358bbfb555d08e530f5830482f3b2.
- **CI evidence:** Agent Engine Python run 52070479894 passed all six Python/OS jobs; repository CI run 52070479951 passed all nine jobs; staging smoke run 52070479893 passed.
- **Finding:** SQLite persisted checkpoint data but not the immutable GoalSpec or a restart-portable remaining timeout. A monotonic deadline cannot be reused across process restarts.
- **Change:** added AutonomousRunEnvelope schema v1 with strict goal/checkpoint association, bounded remaining timeout, explicit status, duplicate-key rejection, and JSON round-trip validation.
- **Safety boundary:** serialization only, not runtime resume. In-flight work, pending approval, and side-effect idempotency remain unresolved.
- **Next:** add envelope storage and define restart transitions before runtime hooks.
- **Mini note:** Context → checkpoint lacked goal/budget envelope; Finding → monotonic deadline is not portable; Decision → store remaining duration with GoalSpec and checkpoint; Next → envelope persistence and safe resume; Evidence → envelope regression tests.


### CI follow-up — 2026-12-27 (run-envelope test import correction)

- **Failure evidence:** Agent Engine Python run `52072225426` failed all six Python/OS matrix jobs at three new run-envelope tests; 243 tests passed and one platform-specific symlink test was skipped in the inspected job.
- **Root cause:** `AutonomousRunEnvelope` was implemented and exported by `qae_autonomous.py`, but the test module's explicit import list omitted the class. The resulting `NameError` was repeated in all three tests; implementation behavior was not reached.
- **Fix:** add the missing `AutonomousRunEnvelope` import to `agent-engine/tests/test_autonomous.py`; preserve all assertions and runtime code.
- **Other workflows:** repository CI `52072225422` passed 9/9; staging smoke `52072225432` passed.
- **Verification gate:** rerun the full six-job Python matrix, Ruff, benchmark smoke, repository CI, and staging smoke on the corrected head. Do not mark the run-envelope contract verified until they pass.
- **Scope:** test import and PR33 living documentation only; PR28, PR30, and PR31 implementation remains untouched.

### CI follow-up — 2026-12-27 (run-envelope timeout fixture correction)

- **Failure evidence:** Agent Engine Python run `52087211680` failed its first completed job (Python 3.12 / Ubuntu) in two run-envelope tests; 245 tests passed. The remaining matrix jobs were still queued/in progress at inspection.
- **Root cause:** the round-trip fixture supplied 42.5 seconds and the duplicate-key fixture supplied 10 seconds while their helper GoalSpec retained a 2-second total timeout. `AutonomousRunEnvelope` correctly rejected remaining time greater than the goal budget.
- **Fix:** give those fixtures explicit total timeout budgets (60 and 20 seconds respectively); retain strict runtime validation and all assertions.
- **Correction commit:** recorded in this commit; no production runtime behavior is changed.
- **Verification:** rerun all six Python/OS jobs, Ruff, benchmark smoke, repository CI, and staging smoke. Do not mark the run-envelope contract verified until all required checks pass.
- **Scope:** test fixtures and PR33 living documentation only; PR28, PR30, and PR31 implementation remains untouched.

### CI follow-up — 2026-12-27 (public export line-length correction)

- **Failure evidence:** Agent Engine run `52087353150` failed all six matrix jobs at Ruff E501. In the inspected Python 3.11 / Ubuntu job, all 247 tests passed before Ruff identified one 116-character line in the `qae_autonomous.py` `__all__` export list.
- **Root cause:** adding `AutonomousRunEnvelope` made one public-export line exceed the configured 100-character limit.
- **Fix:** wrap the export list across lines; public exports and runtime behavior remain unchanged.
- **Other workflows:** repository CI run `52087353078` passed 9/9; staging smoke `52087353102` passed.
- **Verification:** rerun the six Python/OS jobs, lint, benchmark smoke, repository CI, and staging smoke. Run-envelope serialization remains unverified until all required checks pass.
- **Scope:** formatting of the PR33 module export and living documentation only; PR28, PR30, and PR31 remain untouched.

### Hardening — strict run-envelope deserialization

- **Verified preceding head:** Agent Engine Python CI `52096867970` passed all 6/6 Python 3.11/3.12/3.13 × Ubuntu/Windows jobs. Repository CI `52096867995` and staging smoke `52096867985` were still running at the time of this change; their final conclusions are tracked separately.
- **Finding:** `tuple(raw_goal[...])` would accept a string and silently turn it into a tuple of characters. Schema version `1.0` also compared equal to integer version `1`; non-string status values could trigger a low-level membership TypeError.
- **Change:** require success_criteria and constraints to be JSON arrays, context to be an object, status to be a string, and schema_version to be an actual integer (not bool/float). Checkpoint schema version receives the same integer-only check.
- **Regression tests:** malformed strings/null/objects for array fields, non-string status, and floating-point schema version are rejected.
- **Safety boundary:** strict parsing only; no runtime resume, approvals recovery, in-flight operation replay, or exactly-once guarantee is introduced.

### CI follow-up — 2026-12-27 (envelope schema version type guard)

- **Failure evidence:** Agent Engine run `52097052910` exposed one failure in Python 3.12 / Ubuntu: 248 tests passed and the new float-version regression test failed because `1.0 == 1` in Python.
- **Root cause:** the initial strict-version edit matched the checkpoint parser but left the corresponding run-envelope parser's equality-only check unchanged.
- **Fix:** apply the integer-only schema version guard to the remaining run-envelope parser. Both checkpoint and envelope now reject booleans and floats as schema versions.
- **Verification:** the six-job matrix was still running when the first failure was inspected; rerun the complete Python matrix and all repository/staging workflows on the corrected head.
- **Scope:** one parser guard plus process documentation; no runtime execution behavior or PR28/PR30/PR31 files changed.

### CI follow-up — 2026-12-27 (strict schema guard Ruff formatting)

- **Failure evidence:** Agent Engine run `52097190114` failed completed Ubuntu jobs at Ruff E501. The two new integer-only schema checks (checkpoint and envelope) were each 102 characters, exceeding the 100-character limit. The Python tests did not reach a completed lint gate on those jobs.
- **Fix:** wrap both boolean/type/version conditions across multiple lines without changing validation semantics.
- **Verification:** remaining matrix jobs were still running when the failure was inspected; run all six Python/OS jobs and repository/staging workflows on the corrected head.
- **Scope:** formatting only plus PR33 process log; no validation semantics or unrelated PRs changed.

### Process log — 2026-12-27 (SQLite run-envelope persistence)

- Prior head `f53e66ac4f52257b783949f77ffb7743dc4957ee` verified: Agent Engine run `52097312717` (6/6), repository CI `52097312718` (9/9), staging smoke `52097312697` passed.
- Added a separate SQLite table and replaceable async `RunEnvelopeStore` protocol for complete `AutonomousRunEnvelope` records. The existing checkpoint table and API are unchanged.
- Save/delete use `BEGIN IMMEDIATE` and optimistic revision checks; load validates the envelope goal ID against its storage key. Blocking SQLite work runs in worker threads.
- Added cross-instance, revision/CAS, delete/missing, and invalid-configuration tests.
- Runtime integration and resume remain deliberately deferred until settled iteration-boundary and approval/idempotency semantics are designed.
- New head CI is pending; do not mark this slice verified until all required workflows pass.

### CI follow-up — 2026-12-27 (run-envelope test import ordering)

- **Failure evidence:** Agent Engine run `52099434497`, Python 3.11 / Ubuntu job `161096639322`: all **252 tests passed**; Ruff then reported one `I001` import-order violation in `tests/test_autonomous.py`.
- **Root cause:** the newly added `StoredAutonomousRunEnvelope` import was placed before `StepExecutionResult`, contrary to Ruff's alphabetical ordering.
- **Correction:** reorder those two imported names only. No production code, test assertions, or lint rules changed.
- **Other workflows:** repository CI and staging smoke were still running at inspection; their results are not inferred from this failure.
- **Next:** rerun the complete six-job Python matrix, repository CI, and staging smoke on the corrected head.


### Runtime durable-boundary integration (2026-12-27)

- [x] Wire optional run-envelope storage into autonomous runtime at settled iteration boundaries.
- [x] Restore next iteration, observations/results, failure detector, and remaining active-runtime budget.
- [x] Require explicit `allow_replay=True`; never silently replay potentially side-effecting work.
- [x] Re-run approval callbacks for replayed steps; do not persist or bypass pending approval.
- [x] Expose persisted revision and preserve optimistic CAS.
- [x] Test interruption after committed boundary, prior-iteration non-replay, terminal-state rejection, and stale writer conflict.
- [ ] Add step-level intent/result journal and executor idempotency-key contract before automatic recovery/retries.
- [ ] Add worker leases and queue ownership before distributed execution.

### CI follow-up — 2026-12-27 (runtime recovery test import)

- **Failure evidence:** Agent Engine run `52102452028`; Python 3.12/Ubuntu and Python 3.13/Ubuntu each reported 253 passed and 2 failed in the new recovery tests.
- **Root cause:** tests referenced `AutonomousError` for the explicit replay gate and terminal-state rejection but omitted it from the test module's imports. The runtime assertions were not reached at those two lines.
- **Correction:** add the missing public exception import in alphabetical order. No runtime logic or test expectations changed.
- **Next:** rerun the full six-job Python matrix, repository CI, and staging smoke on the corrected head. The prior base head passed all required workflows.


### Task 05 follow-up — runtime recovery verification and revision preflight (2026-12-27)

- Verified corrected runtime-recovery head `a3abc380640ca1991f1908fcc41f19267f2a88c4`: Agent Engine Python `52102605415` 6/6; Repository CI `52102605431` 9/9; staging smoke `52102605421` passed.
- Next hardening: compare the stored envelope revision against `expected_revision` before planner/executor work. Regression asserts stale writers execute zero steps.
- Preflight is not a worker lease: another worker may still race after the read. Step journal/idempotency keys and durable worker ownership remain mandatory future work.
- New preflight code/tests require fresh CI; do not reuse the preceding head's green status.


### Task 05 follow-up — durable step journal (2026-12-27)

- Added `qae_step_journal.py` with SQLite write-ahead intent/result storage and stable idempotency keys.
- Runtime now records intent before executor calls, persists settled results, reuses completed/failed entries without duplicate executor calls, and refuses unresolved started intents.
- Added three regressions for persistent intent/result, settled-step recovery, and unresolved-intent fail-closed behavior.
- Explicit limitation: a write-ahead journal cannot prove whether an external side effect happened immediately before a crash. No exactly-once claim; reconciliation/provider idempotency and worker leases remain open.
- Fresh CI is required on the new head.


### CI follow-up — durable journal recovery test identity (2026-12-27)

- **Failure evidence:** Agent Engine Python run `52105584930` failed all six matrix jobs; inspected Python 3.12/Ubuntu job had 257 passed and one failed. The unresolved-intent regression inserted a manually chosen key, while runtime correctly derives a stable SHA-256 key from goal/iteration/step identity.
- **Root cause:** the fixture represented a different idempotency identity, so the journal rejected it as an identity conflict before reaching the unresolved-intent guard.
- **Fix:** make the fixture derive the exact same stable key as runtime. Production key derivation and fail-closed behavior remain unchanged.
- **Packaging finding:** add `qae_step_journal` to setuptools `py-modules`; otherwise the source file is not installed as an importable module in built/editable package contexts.
- **Verification:** latest head requires a fresh six-job Python matrix, repository CI, and staging smoke. Previous failure must not be treated as green.


### CI follow-up — journal test and Ruff cleanup (2026-12-27)

- **Evidence:** Agent Engine run `52105853380`, Python 3.12 / Ubuntu: all 258 tests passed; Ruff then reported four autofixable issues: multiline import formatting (I001), unnecessary UTF-8 encode arguments (UP012, source and fixture), and `Mapping` imported from `typing` rather than `collections.abc` (UP035).
- **Correction:** normalize the import block, use default UTF-8 `.encode()`, and move `Mapping` to `collections.abc`. No journal semantics or test expectations changed.
- **Verification:** fresh CI required on the correction head; test success on the prior head does not imply lint success.



### Task 05 — supervised worker lifecycle

- [x] Add async worker supervisor with bounded concurrency and polling.
- [x] Renew leases while handlers run; cancel handlers on lease loss/heartbeat failure.
- [x] Route handler exceptions and invalid result shapes through retry/dead-letter policy.
- [x] Stop claiming work on shutdown and drain in-flight handlers.
- [x] Add 18 focused worker supervisor regression tests.
- [ ] Connect worker task identity to autonomous run-envelope and step-journal identity.
- [ ] Add subprocess crash/restart tests and process health/metrics.
- [ ] Add deployment guidance for SQLite filesystem constraints and future network queue adapters.

The worker supervisor is a lifecycle layer over the existing queue, not yet an
autonomous runtime dispatcher. At-least-once delivery and external side-effect
ambiguity remain explicit.


## CI follow-up — worker concurrency test drain semantics (2026-12-27)

- **Evidence:** Agent Engine run `52121314294` failed on all six matrix jobs at the same test assertion; the inspected Ubuntu/Python 3.13 and Windows/Python 3.13 jobs each reported 305 passed and one failed (Windows additionally skipped the privileged directory-symlink case).
- **Root cause:** the event barrier correctly observed two simultaneous handlers, but the test immediately signaled graceful shutdown. The worker contract intentionally stops claiming new tasks after shutdown, so only the first active pair completed and the remaining three tasks correctly stayed queued. This was a test orchestration error, not a concurrency-limit violation.
- **Correction:** the regression now counts handler starts and requests worker shutdown only after all five tasks have been claimed. It still asserts the peak active handler count is exactly two and that all five queue records reach `completed`; no sleep-based synchronization or weakened assertion is used.
- **Scope:** test-only correction plus this process record. Worker shutdown semantics remain unchanged.
- **Verification:** corrected-head Agent Engine matrix, Ruff/benchmark smoke, repository CI, and staging smoke are pending. Do not mark the worker lifecycle verified until all required workflows pass.


### Task 05 CI follow-up — worker claim contention (2026-12-27)

- Failed head `454187cc9b9f8d2467311a15b90211bab456e8eb`: Windows Python 3.11 concurrency barrier timed out; Windows Python 3.12 heartbeat test observed an expired short lease. Windows Python 3.13 and all Linux jobs passed. Repository CI and staging smoke passed.
- Added same-instance claim serialization in `QAEWorker`; this does not serialize handler execution or weaken the configured concurrency limit.
- Reworked the concurrency regression around an explicit release barrier and all-five-started condition. Retained assertions for peak concurrency two and five completed tasks. Increased heartbeat test margin while preserving a handler duration longer than the lease.
- Commits: `133aebb8f7bd09e37f61e9747298a78a8decb606`, `1e91fc1c3fcddf4683f619ceb6c5283f70b3ed1c`.
- Latest head requires fresh complete CI; no success is inferred.



### Task 05 — autonomous queue dispatch integration (2026-12-28)

- [x] Add a versioned queue payload adapter from `GoalSpec` to the existing durable task queue.
- [x] Enforce matching task ID, queue goal ID, and payload goal ID.
- [x] Dispatch new goals through `AutonomousAgentRuntime.run` with the run-envelope store and step journal.
- [x] Recover terminal run envelopes after the runtime persisted but before the worker completed the queue record; do not execute settled steps again.
- [x] Require explicit `allow_replay=True` before resuming a stored `ready` envelope.
- [x] Add regression tests for dispatch, terminal-envelope recovery, replay denial, and identity mismatch.
- [ ] Add subprocess crash/restart and two-process ownership/fencing tests.
- [ ] Add explicit worker-to-runtime lease cancellation/fencing proof and health metrics.

**Safety boundary:** this is queue-to-runtime dispatch, not exactly-once execution.
The worker queue remains at-least-once. The step journal fails closed on unresolved
intents; terminal envelopes prevent replay after a completed runtime save. A
crash between external side effect and journal settlement remains ambiguous and
requires provider idempotency or manual reconciliation. SQLite is still a
shared-local-filesystem primitive, not a network queue.


## Process log — 2026-12-28 (cross-process queue ownership and crash recovery tests)

- The restored integration head `f5a9261525034974996fdd49dbd43c3f3b95d3b6` passed Agent Engine Python CI (6/6), repository CI (9/9), and staging smoke (1/1).
- Added spawn-based multiprocessing regressions using independent Python processes and the same persistent SQLite file:
  1. Two processes race for one task; exactly one may acquire the lease.
  2. Four processes claim four ready tasks; each receives a distinct task and lease token.
  3. A process claims a task and exits; after lease expiry a new process reclaims it, and the previous process's token is rejected when it attempts completion.
- These tests validate SQLite atomic claim/fencing across OS processes, not remote hosts or network filesystems. They do not prove exactly-once external effects.
- New tests are committed with this log; verification on the new head is pending. Do not mark cross-process recovery VERIFIED until Windows and Linux matrix jobs pass.
- Next batch: worker heartbeat/lease-loss race tests, cancellation settlement semantics, stale-worker side-effect guidance, worker health counters, and memory/telemetry adapters.


## Process log — 2026-12-28 (worker health counters and lease diagnostics)

- Added immutable `WorkerStats` snapshots with claimed/completed counts, handler failures, lease losses, heartbeat successes, and unexpected heartbeat errors.
- Counters are process-local and reset with a new worker instance; they are not durable fleet-wide metrics.
- Lease loss and unexpected heartbeat/storage errors are counted separately. Both still cancel the active handler after heartbeat failure.
- Added five focused regression tests, including cancellation assertions.
- Cross-process queue head `9b9f35bb9fec62f43fca1a0dddd62ae1da3688fc` passed Agent Engine Python 6/6, repository CI 9/9, and staging smoke 1/1.
- This new head requires fresh CI. Phase 5 remains in progress until the full matrix passes.
- Scope: PR33 worker source/tests/docs only; PR28/PR30 remain merged dependencies and PR31 remains untouched.


### CI correction — worker metrics imports and formatting

- Latest worker metrics head completed the Python test suite: 318 tests passed on the inspected Ubuntu/Python 3.11 and 3.12 jobs.
- Ruff then found one import-order issue in `qae_worker.py` and three overlong test setup lines. No test assertion failed.
- Corrected import ordering and wrapped the three setup calls without changing behavior or weakening tests.
- The earlier CI failure belongs to the pre-correction head; the correction head requires fresh full CI before verification.


### CI correction — worker heartbeat error test line length (2026-12-28)

- **Failure evidence:** Agent Engine Python run `52191656531` completed all 318 collected tests successfully on the inspected Linux jobs and 317 passed/1 platform skip on Windows, but all six matrix jobs failed Ruff with the same E501 at `tests/test_worker.py:313` (116 characters; configured limit 100).
- **Root cause:** the last unexpected-heartbeat-error regression had one long `QAEWorker` constructor line. This was a lint-only failure; no test assertion failed.
- **Correction commit:** `4a191bed06a9563a1a81ff6d251f76e7f6dd67cf` wraps that constructor across lines. Runtime logic, assertions, and lint policy are unchanged.
- **Other workflows on the failed head:** repository CI `52191656509` passed; staging smoke `52191656529` passed.
- **Verification:** a fresh Agent Engine matrix, repository CI, and staging smoke on the corrected head are required. Do not call the worker metrics slice VERIFIED until all required workflows pass.
- **Scope:** one test formatting correction and PR33 living-document updates only; PR28/PR30 remain consumed dependencies and PR31 remains untouched. PR33 remains Draft/unmerged.


### Follow-up correction — worker test line-break encoding (2026-12-28)

- **New CI evidence:** Agent Engine run `52218932802` failed all six matrix jobs during test collection. The source contained literal backslash-n sequences in the constructor line, producing `SyntaxError: unexpected character after line continuation character`; the earlier E501 was therefore not actually corrected by commit `4a191bed06a9563a1a81ff6d251f76e7f6dd67cf`.
- **Root cause:** the GitHub contents update encoded the intended line breaks as two literal characters (backslash + n) inside the Python source.
- **Actual correction:** commit `d1ca72649baa55e1ed5431072095691a58cf05ee` replaces that single source line with four real Python lines. The file was fetched again to verify the resulting line structure.
- **Other workflows:** repository CI `52218932780` and staging smoke `52218932799` passed on the malformed-source head; they do not validate Python test collection.
- **Verification:** fresh Agent Engine Python, repository CI, and staging workflows are pending on the corrected code plus subsequent coordination changes. Do not mark the worker slice or Phase 5 complete.
- **Scope:** PR33 only. The new multi-agent coordination module is separate from the durable worker implementation. PR28/PR30 remain consumed dependencies; PR31 remains untouched. PR33 remains Draft/unmerged.


## Multi-agent coordination — first bounded delegation slice (2026-12-28)

- Added `agent-engine/qae_coordination.py` above the existing `AgentOrchestrator`; existing dispatch behavior is unchanged.
- Added `AgentProfile`, strict schema-v1 `DelegationEnvelope`, and `DelegationOutcome` contracts.
- Added exact-field/duplicate-key/schema-type checks, JSON-only finite context validation, isolated context copies, unique delegation/task IDs, one correlation ID per batch, registered-specialist-only dispatch, max batch/depth/concurrency limits, stable result order, partial failure outcomes, and cancellation propagation.
- Added `agent-engine/tests/test_coordination.py` covering round-trip, duplicate/unknown fields, boolean schema version, invalid context, profile registration, bounded concurrency, order, partial failure, duplicate identity, correlation, depth, context isolation, and cancellation.
- Added `qae_coordination` to setuptools `py-modules` and documented the experimental API.
- This is a bounded fan-out primitive, not a complete supervisor: dependency-aware waves, capability-based routing, conflict resolution, run-wide spawn budgets, durable delegation, and TypeScript workflow adapter remain open.
- Fresh CI is required; no test pass is claimed yet.


### Coordination verification — head 73d61f0 (2026-12-28)
- Agent Engine Python CI 52260475819: completed successfully.
- Repository CI 52260475830: completed successfully.
- Staging smoke 52260475771: completed successfully.
- These checks include schema-v1 optional timeout_seconds and required_capabilities, legacy envelope compatibility, and capability denial before specialist invocation.
- New dependency-wave code committed after this head and is not covered by these successful runs.


### Run-wide delegation budget (2026-12-28)
- `AgentCoordinator` now has a default total budget of 64 delegations per coordinator run, in addition to the per-batch cap.
- Tracks consumed/remaining budget and prevents reuse of delegation/task IDs across batches.
- Budget reservation occurs before awaiting execution; cancellation/failure does not refund the reservation.
- Tests added; latest CI pending.


## Delegation DAG preflight hardening (2026-12-28)
- `delegate_waves` now validates the entire graph before dispatching any specialist: envelope types, correlation/parent identity, unique run IDs, depth, registered specialist role, required capabilities, and total run budget.
- This prevents partial side effects when a later dependency wave contains an invalid capability or would exceed the total run budget.
- Added tests proving invalid correlation, capability, and total-budget conditions fail before the provider is invoked.
- Fresh CI remains pending for the latest source/test changes.


## Deterministic supervisor routing — implementation (2026-12-28)
- Added integer priority to specialist profiles and `select_specialist` for deterministic capability-aware routing.
- Selection order is explicit preferred-agent order, then descending profile priority, then stable agent-name ordering; excluded agents and capability mismatches are filtered before selection.
- No eligible specialist fails closed. No model-generated routing expression or shell execution is introduced.
- Added tests for priority, capability filtering, preference, exclusion, no-match behavior, invalid priorities, and deterministic selection.
- Fresh CI pending.


## Deterministic conflict resolution — implementation (2026-12-28)
- Added `resolve_conflict` with explicit `first_success`, `priority`, and `consensus` strategies.
- Priority resolution selects the highest-priority registered specialist and breaks ties by agent name; input order does not affect this strategy.
- Consensus requires exact normalized text agreement (surrounding whitespace ignored); disagreement fails closed instead of silently selecting a potentially conflicting answer.
- Failed results are excluded; malformed, duplicate-agent, mixed-task, or unregistered candidates are rejected.
- Added regression tests for priority/tie-break, first-success, consensus, disagreement, unsupported policy, and invalid candidates. Fresh CI pending.


**Task 4 mini note (2026-12-29)**
> Implemented `qae_tools.py` as a Python host boundary rather than recreating PR30's TypeScript registry. Grants bind tenant + agent + goal + run + tool + capability. Sensitive calls can require one-use approval bound to canonical arguments and expiry. Mandatory audit failures stop execution. Async handlers only: this provides cooperative timeout/cancellation, not OS isolation. Next: versioned TS host transport, durable audit/approval persistence, and an isolated process boundary before untrusted code execution.


## Implementation update — 2026-12-30 (worker lifecycle and tool-audit locking)

- **Worker lifecycle decision:** QAEWorker instances are explicitly single-use. A worker rejects a second serve() call after shutdown, and rejects serving if stop() was called before startup. This avoids the previous silent no-op caused by the permanently-set stop event; restart uses a fresh worker instance.
- **Regression coverage:** added tests for second serve after shutdown and stop-before-serve.
- **Tool-host concurrency finding:** approval-denial and quota-denial audit callbacks were awaited while holding the shared policy lock. A re-entrant audit sink could deadlock when it called back into approval issuance.
- **Correction:** approval validity/consumption and quota reservation are now decided under the lock; mandatory audit writes happen after releasing it. The one-use approval is still consumed atomically before the handler can run, and quota reservation remains atomic.
- **Regression coverage:** a re-entrant approval-denial audit sink calls issue_approval and must finish within a bounded timeout.
- **Security boundary unchanged:** ToolIdentity must be constructed from trusted host-authenticated context. This Python host is not a sandbox; registered handlers are trusted in-process code. Durable/tamper-evident audit, cross-process approval persistence/revocation, immutable schema snapshots, and Python↔TypeScript transport remain open.
- **Verification:** source and tests are committed, but the new head must pass the full Agent Engine Python matrix, repository CI, and staging smoke before these slices are marked VERIFIED.

## Phase progress estimate — 2026-12-30

Percentages are engineering-scope estimates, not test-pass rates. A phase is only complete when its documented exit criteria are met.

| Phase | Estimated completion | Basis / remaining work |
|---|---:|---|
| 0 — Audit and baseline | 90% | Inventory, boundaries, baseline CI and benchmark evidence exist; targeted review and complete bridge contract remain. |
| 1 — Autonomous core | 75% | Bounded plan/act/evaluate, budgets, persistence, resume, journal and dispatch exist; versioned state evolution, richer tracing/budgets and host integration remain. |
| 2 — Multi-agent coordination | 80% | Delegation, waves, capability routing, run budget and conflict strategies exist; durable delegation and TypeScript workflow bridge remain. |
| 3 — Persistent memory | 65% | Scoped SQLite store, provenance, expiry, audit and wire schema exist; live TypeScript memory adapter/runtime injection and backend interoperability remain. |
| 4 — Permissioned tools | 60% | Exact grants, schema validation, approvals, quotas, async timeout/cancellation and mandatory audit boundary exist; TS transport, durable audit/approval lifecycle, schema immutability and OS/container isolation remain. |
| 5 — Durable execution | 75% | SQLite queue, leases, retry/dead-letter, worker, dispatch, run envelope and step journal exist; lifecycle/race verification, crash ambiguity reconciliation and deployment-grade backend remain. |
| 6 — Rust acceleration | 0% | Profiling-based target selection and extension are not implemented. |
| 7 — GPU backend | 10% | CPU-reference/optional-GPU direction is decided; backend contract, kernels and parity tests remain. |
| 8 — Native training/inference | 35% | Native CPU model, tokenizers, training and inference foundations exist; optimizer-state evolution, Adam/AdamW, quality datasets and further inference improvements remain. |
| 9 — Observability/integration | 20% | Event callbacks and local worker/memory/tool audit counters exist; unified traces/metrics, TS bridge and end-to-end evaluation remain. |

The phase estimates intentionally do not add up to a single overall PR percentage: phases differ in scope and dependency weight. No phase is declared complete solely from these estimates.


### Phase 4 follow-up — immutable registered schemas (2026-12-30)

- ToolDefinition now defensively copies and recursively freezes input/output schema mappings and nested arrays at registration time.
- Schema validation accepts the immutable tuple representation for JSON Schema type unions, required fields and enum values.
- Regression test mutates the caller's original schema and attempts direct mutation through the registered definition; neither can weaken the active policy.
- Remaining Phase 4 work is still substantial: trusted TypeScript host transport, durable/tamper-evident audit, cross-process approval lifecycle/revocation, and OS/container isolation. This does not turn the Python host into a sandbox.
- Fresh full CI is required for this code and test change.


### Phase 5 follow-up — worker supervisor resilience (2026-12-30)

- Worker lifecycle is explicitly single-use; restart on the same instance is rejected with a clear configuration error.
- Lease, heartbeat, and polling durations reject non-finite values as well as zero/negative values.
- process_one preserves external CancelledError when a heartbeat exception races with independent caller cancellation; heartbeat-originated failure remains visible when it caused the cancellation.
- serve() isolates a slot's queue/lease exception, increments a new process-local supervisor_errors counter, applies poll backoff, and continues with remaining queued work rather than cancelling every slot.
- Tests added for cancellation precedence, non-finite timing values, and successful processing of a second task after the first task's heartbeat fails.
- Phase 5 remains in progress. This does not eliminate ambiguous external side effects, and queue delivery remains at-least-once.
- New-head CI is required; no verification is inferred from earlier green runs.


- **Race-free heartbeat propagation:** heartbeat/lease exceptions are now recorded before handler cancellation, eliminating the scheduling window where process_one could suppress the originating exception. Independent caller cancellation remains CancelledError. Fresh CI is still required.


### Phase 3 audit coverage — 2027-01-01 (implementation awaiting CI)

- Added memory `store` audit events after durable insertion and `purge_expired` events with exact ordered deleted IDs.
- Global purge is represented with `scope=None`; it does not fabricate a tenant/agent/goal identity.
- Added four regressions covering successful store audit, store-audit failure after persistence, exact purge IDs, and purge-audit failure after deletion.
- **Important failure semantics:** audit callbacks execute after the SQLite transaction commits. A failing audit sink raises to the caller but cannot roll back the durable mutation. This is explicit and tested; callers need reconciliation because retrying a store with the same ID will correctly conflict.
- This improves local audit coverage only; it does not implement tamper-evident audit storage or a transactional outbox.
- Fresh CI and staging are pending. Phase 3 remains in progress.


## 2027-01-02 — Deep immutability hardening (implementation committed; CI pending)

- `MemoryRecord.metadata` now takes a detached JSON snapshot and recursively freezes nested mappings/arrays. Wire payloads are thawed into independent plain JSON values.
- `DelegationEnvelope.context` now recursively freezes nested JSON state; `to_dict()` returns detached JSON structures. Immutable mapping/tuple inputs are normalized safely.
- Added regression tests for post-construction source mutation, nested mutation attempts, payload isolation, and envelope round-trip.
- Commit: `a2031a1c0d69458e009769b226fbb9d773f7d29e`.
- Validation: previous Python CI run `53138568327` was cancelled, not passed; repository CI and staging smoke passed only on the prior head. Fresh full Python matrix, repository CI, and staging smoke are required for this commit.
- Scope remains PR33 only; PR31 untouched. PR33 remains Draft and unmerged.


### Phase 3 follow-up — immutable tag collections (2027-01-02)

- MemoryRecord and MemoryQuery now convert validated list tags into tuple snapshots. Retained caller lists cannot mutate frozen record/query contracts after construction.
- Added regression tests for both constructors. This complements deep metadata immutability; it does not replace concurrency isolation, TS runtime integration, or full CI.
- Latest implementation commit: pending in this batch. Previous run `53225123558` was cancelled during rapid pushes, not passed; wait for a stable full matrix before marking validation complete.


### Phase 3 follow-up — concurrent scope isolation (2027-01-02)

- Added a concurrent SQLite memory regression that writes 24 records across four independent tenant/user scopes using asyncio.gather, then queries all scopes concurrently and verifies exact isolation.
- The test exercises the parameterized full-scope query path under concurrent connection creation and writes. It is not a distributed-database or network-filesystem guarantee.
- The memory test helper now accepts explicit tags so list-snapshot tests exercise the actual constructor input.
- Latest implementation batch is pending CI; do not treat the test as passing until the Python matrix completes.
