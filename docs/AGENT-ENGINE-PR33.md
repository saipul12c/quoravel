# Quoravel Agent Engine — PR #33 Plan

> Status: Draft / implementation in progress. Autonomous runtime, durable queue/worker/journal, multi-agent coordination, and scoped SQLite memory foundations are implemented. Permissioned tool host is now added with exact grants, payload-bound one-use approvals, quotas, async timeout/cancellation, JSON contract validation, and mandatory audit-sink semantics. The latest completed CI evidence applies to `1793125`; all subsequent Phase 4 commits require fresh CI before being marked verified.
> Branch: `feat/autonomous-hybrid-agent-engine-pr-33`
> Base: `main`
> Architecture decision: Hybrid (Python + Rust + C++/CUDA), autonomous-first, CPU + GPU developed in parallel.
> Last verified baseline: `5c1318d38a5823438caf07e24683a3973c407dd1` (main).

## 1. Mission

Evolve the existing Quoravel Agent Engine (QAE) from a safe, local-first, single-completion agent runtime into a reliable autonomous agent platform that can plan and execute bounded multi-step work, coordinate specialist agents, use persistent memory and permissioned tools, recover from interruption, and use optional accelerated CPU/GPU backends.

The engine remains provider-agnostic and local-first. Native Quoravel inference remains available without Ollama or a cloud API. External providers and accelerated backends are optional.

## 2. Decisions locked for this PR

- **Hybrid languages:** Python owns agent cognition/orchestration and remains the reference implementation; Rust is introduced only for profiled runtime hot paths; C++/CUDA provides optional GPU kernels; TypeScript is the Quoravel framework/SDK integration boundary.
- **Autonomous-first:** the primary product milestone is a bounded Observe → Plan → Act → Evaluate loop with explicit budgets, stop conditions, approvals, cancellation, and traceability.
- **CPU + GPU in parallel:** preserve CPU correctness and availability while developing an optional GPU backend behind the same backend contract. GPU availability must never be a mandatory install/runtime requirement.
- **Compatibility-first:** preserve existing public imports and provider contracts unless a deliberate, tested deprecation path is approved.
- **Minimal commits:** group related implementation, tests, and documentation; target six cohesive implementation commits for the full roadmap, not one commit per tiny task.
- **No automatic merge:** PR remains Draft until the owner explicitly approves promotion/merge.

## 3. Verified baseline and work already present

Evidence reviewed from the current `main` Agent Engine README and source entry points:

### Existing QAE runtime (do not recreate)
- `AgentSpec`, `AgentTask`, `AgentResult`.
- `ModelProvider` and `StreamingModelProvider` contracts.
- `AgentRuntime`, in-process `AgentOrchestrator`, and `ModelRouter`.
- Optional `OllamaProvider` and native `NativeModelProvider`.
- Native provider supports the Quoravel Transformer/tokenizer path and runs inference away from the asyncio event loop.
- QAE HTTP chat-completions endpoint and streaming support.
- The current runtime performs one provider completion for a task; it is not yet a complete autonomous loop.

### Existing native model stack (do not recreate)
- Pure-Python CPU reference tensor/autograd/layers and decoder-only Transformer.
- ByteTokenizer and BPETokenizer; batch preparation.
- Causal language-model training, SGD, validation, deterministic resume support, JSONL token datasets.
- Checkpoint and local model artifact/registry support.
- Greedy/seeded sampling, temperature, top-k, EOS, context truncation, KV cache, batch generation, continuous batching foundation.
- Existing microbenchmarks for generation and attention.

### Verified limitations to address, not conceal
- Native Transformer is a correctness-first CPU reference, not a pretrained production LLM; no pretrained Quoravel weights are bundled.
- No GPU/native optimized kernels, fused batched serving kernels, or distributed training are documented.
- `generate_batch` and `ContinuousBatchGenerator` foundations exist; the continuous scheduler currently advances each sequence separately rather than using fused batched tensor kernels. Attention already has compact causal probability storage, fused Q/K/V projection, and batched execution paths.
- Optimizer/checkpoint support is currently SGD-only; `clip_grad_norm_` and optional `max_grad_norm` during language-model training already exist. Adam/AdamW (including optimizer-state checkpointing), mixed precision, and distributed training are not present in the documented baseline.
- QAE orchestration is in-process; durable queues, persistent agent memory, permissioned tool execution, and isolated execution are not present in the documented baseline.
- Current task path is a single completion, without an autonomous goal/planning/action/evaluation cycle.

Baseline before the PR33 implementation contained 20 Python source modules, 19 test files, and 2 benchmark scripts; the baseline CI collected 224 pytest items per job. PR33 adds qae_autonomous.py and its test file, bringing the current inventory to 21 Python source modules and 20 test files. The first autonomous slice collects 237 pytest items per job and passes all six Python 3.11/3.12/3.13 × Ubuntu/Windows jobs with Ruff clean. Attention and generation benchmark smoke checks pass on Ubuntu/Python 3.13 and their combined artifact is uploaded (run 52047414377). The package metadata description was corrected. This is an evidence-backed baseline/API/CI/benchmark audit; targeted per-file review continues as implementation proceeds.

## 4. Scope boundaries — avoid PR28/PR30 duplication

### PR28 — merged foundation, preserve
PR28 delivered the native QAE/model foundation. PR33 must extend it, not rewrite it. Do not duplicate or replace:
- provider/runtime/router foundation;
- native Transformer, tokenizer, tensor/autograd, training baseline;
- native inference, checkpoint/artifact foundation, and HTTP provider integration.

New functionality should compose with these APIs or introduce a backward-compatible extension.

### PR30 — merged AI package ecosystem, consume through adapters
PR30 delivered the TypeScript AI package ecosystem. PR33 must not recreate package internals such as:
- AI memory, tools, workflows, prompts, evaluation, models;
- RAG, vector stores, telemetry/tracing, connectors, testing;
- guardrails and semantic cache.

Python QAE may add narrow adapter interfaces and protocol bridges to consume those packages/services. Keep business logic in the existing owning package.

### PR31 — active website starter ecosystem, isolate
- Do not change PR31 branch or take over its starter/generator scope.
- Keep PR33 changes under `agent-engine/` and dedicated Agent Engine docs/tests/benchmarks/native backend directories.
- Any starter-facing integration should use stable existing interfaces and be coordinated separately; do not modify PR31-owned files as a shortcut.

## 5. Roadmap and task breakdown

Each task has a corresponding entry in `docs/agent-engine/PR33-TASK-REGISTER.md`. Update that register and this plan whenever a material finding, scope change, implementation, test result, or blocker appears.

### Phase 0 — Repository audit, contracts, and baseline
**Goal:** verify what exists before changing code.
- Inventory every Agent Engine source module, public import, test, benchmark, optional dependency, and CI workflow.
- Map QAE Python contracts to TypeScript `@quoravel/ai-core` and relevant PR30 package boundaries.
- Record adapter contracts already inspected: `QAEProvider` capabilities, memory persistence/scope, tool registry authorization/audit, guardrails, evaluation, telemetry, and tracing.
- Design an explicit Python↔TypeScript transport boundary; Python cannot directly import in-process TypeScript package implementations.
- Record module ownership and protected paths; identify any shared-file overlap.
- Establish reproducible CPU baseline: correctness, TTFT, tokens/sec, concurrency, memory, task latency.
- Identify test gaps and existing tests to extend rather than duplicate.
**Initial audit progress:** file inventory, CI layout, 200 statically counted test functions before the two benchmark-helper tests were added, key runtime/model/training/benchmark files, and the first PR30 adapter contracts have been reviewed. Baseline Agent Engine CI has now passed on all six Python/OS matrix jobs: 222 pytest items per run and Ruff clean. The attention benchmark smoke passed on Ubuntu/Python 3.13 and uploaded its report. Two focused tests for generation benchmark helpers and a generation benchmark CI smoke were added in this PR; their new run is pending. Remaining package-contract mapping is pending.

**PR30 contract notes:** `@quoravel/ai-core` defines `AIProvider`; its current `QAEProvider` advertises `streaming: false`, `tools: false`, `embeddings: false` even though the Python HTTP server has an SSE path. `@quoravel/ai-memory` supplies scoped keyword memory and a persistence adapter contract; semantic retrieval is separate in `@quoravel/embeddings`, `@quoravel/ai-vector-stores`, and `@quoravel/ai-rag`. `@quoravel/ai-tools` supplies argument validation, an optional authorization callback, timeout/cancellation, and audit events; permission labels alone are declarative, the callback enforces policy, audit-sink failures are swallowed, and cancellation is cooperative. It does not provide process isolation or a sandbox. `@quoravel/ai-workflows` already provides dependency-aware DAG execution, retries, timeouts, cancellation, checkpoint, and resume within the application process; PR33 must not recreate a generic workflow engine. `@quoravel/ai-prompts` provides validated templates/revisions; `@quoravel/ai-models` is metadata/capability/cost registry, not provider execution; `@quoravel/ai-rag` composes embeddings and vector stores while delegating generation to the caller. `@quoravel/ai-connectors` owns documents/search/watch connectors. `@quoravel/guardrails` provides input/output verdicts and `@quoravel/ai-evaluation` provides bounded dataset evaluation. Observability primitives are `@quoravel/telemetry` and `@quoravel/tracing` (both in-memory/callback-oriented; no `@quoravel/ai-observability` package directory was found). `@quoravel/ai-core` QAEProvider currently advertises streaming/tools/embeddings as unsupported, even though the Python HTTP server has SSE; the HTTP adapter also rejects `tool` message roles. These are TypeScript packages: a transport/host bridge is required before Python QAE can consume them; do not duplicate their internals.

**Exit:** evidence-backed inventory, compatibility matrix, baseline benchmark artifact, and approved implementation boundaries.

### Phase 1 — Autonomous Agent Core (highest priority)
- [x] Goal contract with explicit description, success criteria, constraints, context, and execution budgets.
- [x] Strict JSON model planner/evaluator with duplicate-key and schema validation.
- [x] Dependency-aware plan graph with stable topological ordering and cycle/missing-edge rejection.
- [x] Bounded Observe → Plan → Act → Evaluate loop using existing QAE providers and AgentOrchestrator.
- [x] Re-planning when evaluation reports an incomplete goal.
- [x] Iteration/step/time budgets, cancellation, optional approval callback, and lightweight event callbacks.
- [x] Initial implementation verified by all six Python CI jobs (237 tests/job, Ruff clean).
- [x] Consecutive repeated-failure circuit breaker with configurable threshold (default 2) and regression tests; this stops repeated failures but does not automatically retry steps.
- [ ] Versioned plan/task state, idempotency-aware retries, durable pause/resume, token/tool budgets, and full tracing remain future work.
**Exit:** deterministic tests prove multi-step execution, bounded termination, cancellation, approval pause/resume, and provider-independent operation.

### Phase 2 — Multi-agent coordination
- Supervisor and specialist roles, delegation contracts, task ownership.
- Reuse `@quoravel/ai-workflows` for generic DAG execution in a TypeScript host through an adapter; keep only minimal Python standalone step-ordering in QAE.
- Shared context with scoped visibility, message envelopes, correlation IDs.
- Dependency-aware parallel execution and concurrency limits.
- Conflict detection/resolution, timeout, cancellation propagation, final synthesis.
- Prevent recursive delegation loops and runaway agent spawning.
**Exit:** integration tests cover successful delegation, partial failure, conflict, cancellation, and resource limits.

### Phase 3 — Persistent memory integration
- Define QAE memory protocols, lifecycle, namespaces, retention, and access controls.
- Use `@quoravel/ai-memory` for scoped keyword memory and its persistence contract; use embeddings/RAG/vector-store packages for semantic retrieval rather than duplicating them.
- Add adapters to existing PR30 memory/embedding/vector-store capabilities where appropriate.
- Keep a minimal in-process test adapter only for deterministic tests; do not build a competing production memory package.
- Add retrieval provenance, relevance thresholds, stale-memory handling, and memory isolation.
**Exit:** restart/retrieval/isolation tests and adapter contract tests; no duplicate PR30 internals.

### Phase 4 — Permissioned tools and sandbox boundary
- [x] Add Python-side tool request/result contracts and an explicit registered-handler boundary; versioned TypeScript transport remains open.
- [x] Enforce exact tenant/agent/goal/run + tool + capability grants, deny by default, and no inherited parent permissions.
- [x] Validate input/output against a deliberately bounded JSON Schema subset.
- [x] Add one-use approval tokens bound to exact identity, tool, canonical argument hash, and expiry.
- [x] Add per-run quotas, per-tool concurrency, async timeout/cancellation, and mandatory audit-sink writes.
- [x] Add adversarial tests for scope escalation, missing grants, malformed data, approval tampering/expiry/replay, audit outage, timeout, cancellation, quota, and concurrency.
- [ ] Add versioned Python↔TypeScript host transport to reuse PR30 tool/guardrail packages.
- [ ] Add durable/tamper-evident audit storage and cross-process approval persistence/revocation.
- [ ] Design OS/container isolation before any untrusted process/code execution; never execute raw model-generated shell/code directly.
**Exit:** Python host-boundary tests are implemented; Phase 4 remains open until bridge, durable audit, and isolation decisions are verified.

### Phase 5 — Durable execution and recovery
- Persistence interfaces and versioned task/agent state schema.
- `@quoravel/ai-workflows` already has in-process checkpoint/resume; QAE must add only missing durable queue/lease/worker recovery semantics, not a second generic DAG runner.
- Durable queue adapter, lease/lock semantics, retries and dead-letter handling.
- Checkpoint/resume, idempotency, crash recovery, cancellation and cleanup.
- Keep storage/queue implementations replaceable; avoid hard dependency on one database or broker.
**Exit:** fault-injection tests prove recovery without duplicate side effects and safe state migrations.

### Phase 6 — Rust runtime acceleration
- Profile first; choose only measured hot paths.
- Add optional Rust extension with Python fallback and stable ABI/API boundary.
- Candidate components: scheduler primitives, high-concurrency request coordination, tokenizer hot paths, cache bookkeeping, serialization.
- Build reproducible correctness/performance comparisons; package wheels only for supported targets.
**Exit:** parity tests pass and benchmark demonstrates a material improvement for the selected workload; otherwise defer that component.

### Phase 7 — GPU backend (parallel track)
- Define backend/device contract while CPU remains reference.
- Optional device discovery, allocation, transfer, cleanup, and error handling.
- Implement and validate GPU matrix multiplication, attention/QKV kernels, KV cache, and batched inference incrementally.
- NVIDIA CUDA is the initial target; keep backend abstraction open for future alternatives.
- Optional dependencies and CI hardware detection; CPU-only install/test remains green.
**Exit:** CPU/GPU numerical correctness tolerances, memory lifecycle, fallback, and benchmark evidence documented. No GPU speedup claims without measurements.

### Phase 8 — Native model training/inference improvements
- Add Adam/AdamW, gradient clipping, dropout and optimizer/checkpoint state as justified by tests.
- Improve dataset/instruction-tuning/evaluation pipelines.
- Mixed precision and quantization only after backend correctness.
- Improve chat template/artifact metadata and safe artifact provenance.
- Later candidates: speculative decoding, paged KV cache, distributed training.
**Exit:** deterministic training/resume tests, quality regression suite, and measured inference/training comparison. Do not create a second Transformer implementation.

### Phase 9 — Observability, evaluation, and framework integration
- Trace autonomous runs, agent delegation, tool calls, memory retrieval, and backend execution.
- Metrics for task success, latency, token use, throughput, memory, failures, and policy denials.
- Adapter integration with `@quoravel/telemetry`, `@quoravel/tracing`, `@quoravel/ai-evaluation`, `@quoravel/ai-prompts`, and testing packages.
- Document TypeScript integration contract and starter usage without modifying PR31-owned files.
- Operational guidance, security model, troubleshooting, migration, and benchmark reports.
**Exit:** end-to-end sample app, traceable run, regression evaluation, and documented CPU-only plus optional accelerated setup.

## 6. Commit plan — keep history small

The initial roadmap, audit, benchmark improvements, autonomous runtime, tests, and documentation are consolidated into one cohesive foundation commit. Future work should be grouped into a small number of phase-aligned commits (target six major implementation commits across the full roadmap),
1. `test(agent-engine): establish contracts and performance baselines` — Phase 0 inventory/tests/benchmarks/docs.
2. `feat(agent-engine): add bounded autonomous execution core` — Phase 1 plus its tests/docs.
3. `feat(agent-engine): add multi-agent and memory adapters` — Phases 2–3.
4. `feat(agent-engine): add secure tools and durable recovery` — Phases 4–5.
5. `feat(agent-engine): add optional Rust and GPU backends` — Phases 6–7.
6. `feat(agent-engine): improve model lifecycle and observability` — Phases 8–9.

This is a target, not a reason to combine unsafe or independently failing changes. Related implementation, tests, and documentation should share a commit. Avoid formatting-only commits and do not split a single coherent task into many commits.

## 7. Quality, security, and performance gates

- Existing Python tests and lint must remain green; add focused tests before changing contracts.
- Test public import compatibility and provider compatibility.
- Test CPU-only installation without Rust/CUDA dependencies.
- Test Rust fallback when extension is absent or fails to load safely.
- Test GPU fallback and numerical parity; GPU is never required.
- Test cancellation, timeouts, budgets, retries, and bounded loops.
- Test tool permissions, path/network boundaries, secret redaction, and audit trail.
- Test task persistence, idempotency, crash recovery, and schema migration.
- Benchmark same hardware/configuration and report median/p90, TTFT, tokens/sec, concurrency, RAM/VRAM, and workload correctness.
- No performance claim based only on language choice or theoretical operation count.
- CI must not rely on GPU hardware unless the job is explicitly optional/labelled; CPU CI remains authoritative for baseline correctness.

## 8. Documentation and finding-capture protocol

Required living documents:
- This plan: scope, decisions, phase state, blockers, acceptance gates.
- Task register: index of each task's prior work, new work, evidence, status, tests, mini-notes, and next action.
- One separate task document per phase under `docs/agent-engine/pr33/tasks/00-...md` through `09-...md`.
- Architecture decision log: language boundaries, API contracts, rejected alternatives, rationale.
- Findings log: date, finding, evidence/path/line or test, impact, decision, follow-up task.
- Benchmark log: hardware, software, command, configuration, raw result, comparison, conclusion.

Whenever a material discovery is made:
1. Record it in the task register immediately.
2. Add an entry to the findings log if it changes scope, architecture, risk, or sequencing.
3. Update this plan and PR description for decisions that affect scope or acceptance.
4. Mark work complete only when implementation and required tests are evidenced.
5. Never overwrite historical findings; append corrections with the reason and evidence.

Mini-note format: **Context → Finding → Decision → Next action → Evidence**. Keep it short and actionable.

## 9. Explicit non-goals for this PR

- Rewriting PR28 runtime/model/tokenizer/training foundation.
- Reimplementing PR30 TypeScript package internals in Python.
- Taking over PR31 website starters/generators.
- Making Ollama, cloud APIs, Rust, CUDA, or GPU mandatory.
- Claiming production-grade pretrained model weights before they exist.
- Unbounded autonomous execution, unrestricted shell access, or silent destructive actions.
- Automatic PR merge, npm publication, or release tagging.

## 10. Current status

- [x] Owner decisions recorded: hybrid architecture, autonomous-first, CPU+GPU parallel.
- [x] Existing QAE README/source baseline reviewed.
- [x] PR28/PR30 non-duplication boundary recorded.
- [x] PR31 isolation recorded.
- [x] Initial roadmap and task register created.
- [x] Phase 0 baseline inventory, public API, CI matrix, pytest/Ruff, attention+generation benchmark smoke, and first PR30 contract map.
- [x] Initial Phase 1 bounded autonomous loop, strict plan/evaluation contracts, cancellation, approval callback, and core tests.
- [x] Phase 1 hardening: stop repeated identical failed-step/error signatures rather than blindly replaying potentially side-effecting steps.
- [x] Phase 1 checkpoint schema v1: strict iteration-boundary JSON snapshot contract and regression tests; persistence and runtime resume are not yet implemented.
- [ ] Remaining Phase 1 work: schema migrations, persistence adapter/runtime hooks, expanded state-machine tests, idempotency-aware retries, pause/resume, token accounting, and host integration.
- [ ] Phases 2–9 implementation and acceptance gates.

**Current progress:** bounded autonomous execution and checkpoint schema v1 are CI-verified. The Ruff correction head `51c528c` passed Agent Engine Python CI (6/6), repository CI (9/9), and staging smoke. A standard-library SQLite checkpoint store with optimistic revisions is now implemented with regression coverage; runtime checkpoint hooks, restart/resume, worker leases, and durable queue semantics remain future work. External tool execution, persistent agent memory, multi-agent supervision, Rust runtime, GPU backend, and training optimizer improvements remain future work.


## 11. Process log — 2026-12-27 (Phase 1 hardening)

- **Prior verified head:** 2977b5342c7b4a5b969c83bcae7852979587a2f8; Agent Engine Python CI, repository-wide CI, and staging smoke test all completed successfully.
- **Finding:** the autonomous loop could repeatedly re-plan the same failed step until its iteration budget was exhausted. Automatically retrying executor calls is unsafe while side-effect idempotency is not guaranteed.
- **Change:** added a configurable consecutive failure-signature detector in qae_autonomous.py. Default threshold: two consecutive iterations with the same failed step IDs and error text. It emits repeated_failure_detected and returns failed; an iteration without failed steps resets the detector.
- **Tests:** regression for repeated identical failures terminating at iteration 2; validation for non-positive thresholds.
- **Decision:** no automatic retries in this slice. Retry semantics require idempotency metadata/keys and explicit retryable-error policy first.
- **Scope:** no PR28/PR30 internals, PR31 starter/generator files, external shell execution, or mandatory runtime dependency changed.
- **Mini note:** Context → bounded autonomous loop; Finding → repeated identical failures could waste the remaining budget; Decision → fail fast without replaying side effects; Next → define idempotency-aware retry and versioned state; Evidence → new tests in agent-engine/tests/test_autonomous.py.
- **Verification:** previous head's three workflows were green; CI for this new head must complete before this slice is marked verified.


## 12. Process log — 2026-12-27 (Checkpoint schema v1)

- **Prior verified head:** b49c342435c4274a1b5d864dcb0e7ab78d04e8f2; Agent Engine Python CI, repository-wide CI, and staging smoke test all succeeded.
- **Finding:** the autonomous loop's observations, plan, results, evaluation, and repeated-failure guard state were process-local only. Durable execution needs a stable snapshot contract before a storage backend is selected.
- **Change:** introduced `AutonomousCheckpoint` schema version 1 for iteration-boundary state. It serializes goal ID, iteration and step counts, observations, plan, step results, evaluation, and repeated-failure detector state.
- **Validation:** exact field sets, duplicate JSON keys, explicit schema version, typed nested records, integer bounds, detector consistency, and JSON-safe values.
- **Tests:** round-trip; reject unknown version; reject duplicate keys; reject inconsistent failure state.
- **Boundary:** no persistence, schema migration, worker lease, or runtime resume is implemented by this change.
- **Mini note:** Context → volatile in-memory loop state; Finding → persistence had no stable state format; Decision → strict schema v1 first; Next → migration/persistence contract and safe runtime checkpoint boundaries; Evidence → `agent-engine/tests/test_autonomous.py`.


## 13. Process log — 2026-12-27 (Checkpoint validation CI fix)

- **CI finding:** Agent Engine Python CI run 52063551749 failed on all six matrix jobs at test_autonomous_checkpoint_rejects_inconsistent_failure_state; Linux reported 241 passed/1 failed and Windows 240 passed/1 failed/1 skipped.
- **Root cause:** implementation diagnostic used 'requires a signature', while the regression asserted 'failure signature'. This is a diagnostic-contract mismatch, not a checkpoint serialization logic failure.
- **Fix:** update the AutonomousCheckpoint diagnostic to 'checkpoint positive failure count requires a failure signature'; keep the regression assertion unchanged.
- **Unrelated checks:** repository CI run 52063551703 and staging smoke run 52063551704 passed for the same head.
- **Verification gate:** rerun all six Python/OS combinations, Ruff, and benchmark smoke on the fix commit; only then mark checkpoint schema v1 verified.
- **Mini note:** Context → strict schema validation; Finding → error diagnostic did not match test contract; Decision → make message precise and preserve regression; Next → full CI rerun; Evidence → run 52063551749 and the named test.


## Process log — 2026-12-27 (Ruff CI correction)

- **Finding:** all six Agent Engine jobs failed at Ruff with three E501 violations in checkpoint parsing (`qae_autonomous.py`, plan-step exact-key validation, step-result type predicate, evaluation exact-key validation).
- **Evidence:** workflow run 52064546643; the same commit's repository CI run 52064546565 (9/9 jobs) and staging smoke 52064546580 passed.
- **Change:** split the three expressions over multiple lines; no logic, schema fields, or test expectations changed.
- **Next:** require a fresh six-job Python matrix and benchmark smoke before marking Task 5 checkpoint slice verified.
- **Mini note:** Context → lint gate; Finding → long validation lines; Decision → preserve strict Ruff and reformat source; Next → rerun CI; Evidence → run 52064546643.


## 14. Process log — 2026-12-27 (Checkpoint CI verification)

- **Verified head:** `51c528c2db2dfdee986c7b06298b9019e7c811ea`.
- **Agent Engine Python CI:** run 52066735587 — all six Python/OS matrix jobs passed.
- **Repository CI:** run 52066735605 — all nine jobs passed.
- **Staging smoke:** run 52066735585 — passed.
- **Finding:** the three Ruff E501 findings were line-length issues only; the checkpoint validation behavior and tests remained intact.
- **Decision:** checkpoint schema v1 is now CI-verified. Do not confuse schema verification with durable runtime resume.

## 15. Process log — 2026-12-27 (SQLite checkpoint persistence)

- **Finding:** a versioned JSON checkpoint could not survive process restart without a storage adapter; synchronous database calls could block the async runtime.
- **Change:** introduced the `CheckpointStore` protocol and `SQLiteCheckpointStore` backed by Python's standard library. Calls use `asyncio.to_thread`; each goal has one stored checkpoint and a monotonically increasing revision.
- **Concurrency:** save and delete require an expected revision, and stale writers receive `CheckpointConflictError`; SQLite transactions serialize competing updates.
- **Tests:** independent store instance reload, create/update revision progression, stale write/delete rejection, delete/missing-row behavior, and invalid database/revision inputs.
- **Boundary:** no runtime checkpoint hook, resumable run envelope, worker lease, durable queue, schema migration, or exactly-once side-effect guarantee has been added.
- **Mini note:** Context → schema v1 was not persisted; Finding → store needed safe cross-instance update semantics; Decision → stdlib SQLite + optimistic revision; Next → runtime integration and crash-recovery design; Evidence → `agent-engine/tests/test_autonomous.py`.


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


## 16. Process log — 2026-12-27 (SQLite verification and resumable envelope)

- **Verified head:** 98b38f0c149358bbfb555d08e530f5830482f3b2 passed Agent Engine Python CI (52070479894, 6/6), repository CI (52070479951, 9/9), and staging smoke (52070479893).
- **Finding:** SQLite persisted checkpoint state but not the immutable GoalSpec or a restart-portable remaining time budget. A monotonic deadline must not be reused across processes.
- **Change:** added AutonomousRunEnvelope schema v1 pairing GoalSpec, checkpoint, remaining timeout duration, and explicit status. Strict field/version checks, duplicate-key rejection, JSON-safe serialization, identity, and timeout bounds are validated.
- **Tests:** envelope round-trip, goal mismatch, timeout bounds, unknown schema, and duplicate-key rejection.
- **Boundary:** envelope is serialization only. Runtime hooks, envelope store, resume controller, pending approval recovery, worker leases, and idempotent side effects remain open.
- **Next:** extend storage to envelopes and define safe resume transitions before runtime integration.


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

## Process log — 2026-12-27 (SQLite run-envelope persistence)

- **Verified previous head:** `f53e66ac4f52257b783949f77ffb7743dc4957ee`; Agent Engine Python run `52097312717` passed 6/6, repository CI run `52097312718` passed 9/9, and staging smoke run `52097312697` passed.
- **Finding:** the versioned run envelope carried GoalSpec and remaining timeout, but only checkpoint snapshots had a persistence adapter.
- **Change:** introduced a separate `RunEnvelopeStore` protocol and `SQLiteRunEnvelopeStore` table. Save/delete use transactional optimistic revisions; SQLite operations are offloaded from the event loop. Existing checkpoint API/table is preserved.
- **Tests:** cross-instance persistence, monotonically increasing revisions, stale write/delete conflicts, deletion/missing row, and invalid database/timeout/revision configuration.
- **Boundary:** no runtime save/load hooks, restart/resume controller, migration framework, worker lease, durable queue, or exactly-once side-effect guarantee.
- **Next:** verify the new head across all workflows. Only then proceed to design runtime resume at settled iteration boundaries, including approval recovery and side-effect idempotency.
- **Scope:** Agent Engine autonomous module/tests/README and PR33 living documents only; PR28/PR30/PR31 remain untouched.

### CI follow-up — 2026-12-27 (run-envelope test import ordering)

- **Failure evidence:** Agent Engine run `52099434497`, Python 3.11 / Ubuntu job `161096639322`: all **252 tests passed**; Ruff then reported one `I001` import-order violation in `tests/test_autonomous.py`.
- **Root cause:** the newly added `StoredAutonomousRunEnvelope` import was placed before `StepExecutionResult`, contrary to Ruff's alphabetical ordering.
- **Correction:** reorder those two imported names only. No production code, test assertions, or lint rules changed.
- **Other workflows:** repository CI and staging smoke were still running at inspection; their results are not inferred from this failure.
- **Next:** rerun the complete six-job Python matrix, repository CI, and staging smoke on the corrected head.


## Process log — 2026-12-27 (integrated runtime persistence and explicit resume)

- **Verified base head:** `04ae8bd304e65b2cb5898214a988a4f78a9f3a74` passed Agent Engine Python CI `52099554312` (6/6), repository CI `52099554294` (9/9), and staging smoke `52099554279`.
- **Finding:** SQLite run-envelope persistence was not connected to autonomous execution; accumulated observations, completed results, next iteration, and failure-circuit state could not be restored.
- **Decision:** persist only after every step and evaluation in an iteration has settled. Store the next iteration index and all prior settled results.
- **Implementation:** optional `store` on `run`; `resume` restores the envelope and carries the optimistic revision; result exposes `checkpoint_revision`.
- **Replay safety:** resume requires explicit `allow_replay=True`. A crash during the current iteration can leave an external side effect unrecorded and cause it to repeat. Approval callbacks run again; no pending approval is silently accepted.
- **Terminal handling:** completed, repeated-failure failed, and iteration-budget incomplete states persist. Mid-iteration cancellation, timeout, approval denial, and max-step exhaustion do not overwrite the last settled snapshot.
- **Timeout:** remaining active-runtime duration becomes a fresh monotonic deadline; process downtime is paused.
- **Tests:** simulated interruption after durable save, replay gate, next-iteration restoration without replaying prior settled work, terminal-state rejection, and stale CAS writer.
- **Remaining:** step intent/result journal, idempotency keys, worker leases, durable queue, and exactly-once side-effect semantics are not claimed.
- **Scope:** PR33 Agent Engine source/tests/docs only; PR28, PR30, and PR31 untouched.

### CI follow-up — 2026-12-27 (runtime recovery test import)

- **Failure evidence:** Agent Engine run `52102452028`; Python 3.12/Ubuntu and Python 3.13/Ubuntu each reported 253 passed and 2 failed in the new recovery tests.
- **Root cause:** tests referenced `AutonomousError` for the explicit replay gate and terminal-state rejection but omitted it from the test module's imports. The runtime assertions were not reached at those two lines.
- **Correction:** add the missing public exception import in alphabetical order. No runtime logic or test expectations changed.
- **Next:** rerun the full six-job Python matrix, repository CI, and staging smoke on the corrected head. The prior base head passed all required workflows.


## Process log — 2026-12-27 (runtime recovery verification + preflight hardening)

- Corrected runtime recovery head `a3abc380640ca1991f1908fcc41f19267f2a88c4` is green: Agent Engine Python run `52102605415` (6/6), repository CI `52102605431` (9/9), staging smoke `52102605421` passed. Python suite: 255 tests; Ruff clean.
- Finding: optimistic CAS at checkpoint save detects stale writers too late to prevent first-iteration side effects.
- Current change: preflight the run-envelope revision before planning/execution; stale revision returns a failed result and executor is asserted untouched.
- Limitation: read preflight cannot prevent a competing worker from claiming the run immediately afterward. A lease/claim protocol and step-level idempotency journal remain necessary before claiming duplicate-side-effect prevention.
- Scope remains PR33; PR28/PR30 stay as merged dependencies and PR31 is not modified.
- New preflight head is not yet CI-verified.


## Process log — 2026-12-27 (write-ahead step journal)

- Implemented durable per-step intent and result records in a separate SQLite table/module.
- Stable key derives from goal ID, iteration, and step ID. Intent commits before the executor is invoked; result commits after the executor returns or raises a captured step failure.
- Recovery reuses settled results without re-executing the same logical step. A started-without-result record fails closed for operator reconciliation.
- This reduces duplicate execution risk but is not exactly-once: external side effects and local SQLite cannot share a transaction. Provider-level idempotency support and distributed worker leases are still needed.
- New tests and code require fresh CI; no status is inferred from the previous green head.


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


## Process log — 2026-12-27 (durable task queue / worker ownership foundation)

- Previous validation head `ceb5b4e5478ca8550c496acb1bd8af9c87a27f98` is green: Agent Engine Python 6/6, repository CI 9/9, and staging smoke passed.
- Added `qae_task_queue.py`: SQLite atomic claim, worker lease token, lease expiry/reclaim, heartbeat, stale-owner fencing, bounded exponential retry, dead-letter list/requeue, durable JSON payload/result, and idempotent enqueue conflict detection.
- Added a dedicated queue test module covering concurrency, leases, retry and dead-letter lifecycle, persistence, and invalid inputs.
- Added the module to setuptools public `py-modules` and documented at-least-once delivery semantics.
- Important limitation: this is a shared-SQLite worker-ownership primitive, not a network/distributed database. It does not claim exactly-once external effects. Runtime worker supervision and queue/journal integration remain.
- Fresh CI is required on this new head; no verification is inferred from the preceding green commit.



## Process log — 2026-12-27 (supervised worker lifecycle)

- **Baseline verified:** head `a28d877c58820e2072994296109ff34771734c38` passed Agent Engine Python CI run `52112087400`, repository CI `52112087397`, and staging smoke `52112087423`.
- **Finding:** the SQLite queue had claim/lease/retry primitives, but no supervised async worker loop to manage bounded concurrency, lease renewal, handler cancellation, or graceful shutdown.
- **Implementation:** added `qae_worker.py` with an injected async handler, bounded polling slots, lease heartbeat, cancellation on lost ownership/heartbeat error, retry/dead-letter handoff, and graceful draining. Added the module to setuptools public modules.
- **Tests:** added 18 worker-focused test functions/parameterized cases covering completion, empty queue, handler exceptions, invalid results, heartbeat, lease-loss cancellation, concurrency, graceful stop, external stop, double-start, config validation, and settled-task non-reexecution.
- **Boundary:** the worker is not yet wired directly to AutonomousAgentRuntime or the step journal. It does not manage OS process health or remote fleets. Queue delivery remains at-least-once; cancellation cannot undo external side effects.
- **Next:** integrate task IDs with run-envelope/step-journal identity, then add subprocess crash/restart and health/metrics tests.
- **Scope:** PR33 only. PR28/PR30 merged foundations and PR31 remain untouched. This new head requires fresh CI; the baseline's green result is not evidence for the new code.


## CI follow-up — worker concurrency test drain semantics (2026-12-27)

- **Evidence:** Agent Engine run `52121314294` failed on all six matrix jobs at the same test assertion; the inspected Ubuntu/Python 3.13 and Windows/Python 3.13 jobs each reported 305 passed and one failed (Windows additionally skipped the privileged directory-symlink case).
- **Root cause:** the event barrier correctly observed two simultaneous handlers, but the test immediately signaled graceful shutdown. The worker contract intentionally stops claiming new tasks after shutdown, so only the first active pair completed and the remaining three tasks correctly stayed queued. This was a test orchestration error, not a concurrency-limit violation.
- **Correction:** the regression now counts handler starts and requests worker shutdown only after all five tasks have been claimed. It still asserts the peak active handler count is exactly two and that all five queue records reach `completed`; no sleep-based synchronization or weakened assertion is used.
- **Scope:** test-only correction plus this process record. Worker shutdown semantics remain unchanged.
- **Verification:** corrected-head Agent Engine matrix, Ruff/benchmark smoke, repository CI, and staging smoke are pending. Do not mark the worker lifecycle verified until all required workflows pass.


## CI follow-up — Windows worker claim contention (2026-12-27)

- Failed head `454187cc9b9f8d2467311a15b90211bab456e8eb`: Agent Engine run `52126973610` failed Windows Python 3.11 and 3.12; Linux 3.11–3.13 and Windows 3.13 passed. Repository CI `52126973475` passed 9/9 and staging smoke `52126973493` passed.
- Windows Python 3.11 timed out before observing two active handlers; Windows Python 3.12 observed the 60ms heartbeat lease expire under runner load. The test was not weakened.
- Added per-worker async claim serialization to avoid same-instance SQLite claim contention while preserving concurrent task execution. Reworked the test around an explicit release barrier and all-five-started condition; it retains `peak == 2` and five-completed assertions. Increased heartbeat test timing margin while still requiring the handler to outlive the lease without renewal.
- Commits: `133aebb8f7bd09e37f61e9747298a78a8decb606`, `1e91fc1c3fcddf4683f619ceb6c5283f70b3ed1c`.
- Latest-head full CI is pending; worker lifecycle is not considered verified until all Windows/Linux matrix jobs, repository CI, and staging smoke pass.


## Process log — 2026-12-28 (queue-to-autonomous dispatch)

- The preceding head `7b84a07d074e09e47c468197c4e9d9ded23dddb1` passed Agent Engine Python CI (6/6), Repository CI (9/9), and staging smoke.
- Added `qae_task_dispatch.py` to connect versioned queue payloads with the existing autonomous runtime, run-envelope store, and step journal.
- Queue identity is deliberately strict: `task_id == goal_id == GoalSpec.id`. This gives one durable queue identity per autonomous run and prevents accidental cross-goal dispatch.
- New runs use `runtime.run`; a stored `ready` envelope requires explicit replay consent before `runtime.resume`; terminal envelopes are returned without re-running completed steps. Unresolved journal intents remain fail-closed.
- Added focused tests for normal dispatch, terminal-envelope recovery after the runtime/queue completion gap, replay denial, and identity mismatch. Added the module to setuptools `py-modules`.
- **Limitations:** no exactly-once guarantee; queue delivery remains at-least-once. A side effect followed by a crash before journal settlement is ambiguous. SQLite is not a network queue. Process-level crash/restart, multi-process ownership/fencing, and health metrics remain next.
- **Verification:** fresh Agent Engine matrix, repository CI, and staging smoke are required for this implementation head; no validation is inferred from the preceding green head.
- Scope remains PR33 only; PR28/PR30 merged foundations are consumed, PR31 remains untouched. PR remains Draft and unmerged.


## Process log — 2026-12-28 (cross-process queue ownership validation)

- Verified restored integration head `f5a9261525034974996fdd49dbd43c3f3b95d3b6`: Agent Engine Python CI `52180339516` passed 6/6, repository CI `52180339514` passed 9/9, staging smoke `52180339641` passed 1/1.
- Added three deterministic spawn-based multiprocessing tests for one-task contention, distinct multi-task claims, and crash/lease-expiry recovery with stale-token fencing.
- The tests use a shared persistent SQLite file and controlled timestamps; they avoid arbitrary sleeps and make no remote/distributed filesystem claim.
- New-head CI is pending. Phase 5 remains IN_PROGRESS until these tests pass and worker lifecycle/dispatch acceptance is complete.
- Scope: PR33 queue tests and living docs only. PR28/PR30 remain consumed merged dependencies; PR31 remains untouched. PR33 stays Draft and unmerged.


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


## Verification update — multi-agent capability/deadline slice (2026-12-28)
- Head 73d61f0c0e86317e6f422ce51ea84c927c06dead passed Agent Engine Python CI (52260475819), repository CI (52260475830), and staging smoke (52260475771).
- Verified behaviors include backward-compatible schema-v1 optional timeout/capability fields, finite positive delegation deadlines, timeout-vs-provider-error distinction, capability authorization before specialist invocation, and cancellation semantics.
- Dependency-aware delegation waves are a subsequent implementation slice and are not covered by those runs.


## Implementation update — 2026-12-30

- The previous baseline CI has now completed: Agent Engine Python matrix run 52525596766 passed 6/6; Repository CI run 52525596793 passed 9/9; staging smoke run 52525596826 passed 1/1. These runs validate the baseline head recorded before the newest worker/tool hardening commits, not the newest commits below.
- Worker lifecycle is now explicitly single-use. QAEWorker rejects restart on the same instance after stop/serve completion, and rejects start after stop-before-serve. A fresh worker instance is required for a new serving lifecycle.
- Permissioned tool audit callbacks no longer execute while holding the policy lock. Approval consumption and quota reservation remain atomic; audit writes are performed after releasing the lock. A re-entrant audit regression guards against lock deadlock.
- New Python source/test changes require fresh CI. Do not mark these latest changes VERIFIED until the complete matrix, repository CI, and staging smoke pass.
- The Python tool host remains a trusted in-process boundary, not a sandbox. Identity must come from a trusted host-authenticated context; durable audit, approval persistence/revocation, schema immutability, and Python↔TypeScript transport remain open.
- PR33 remains Draft and unmerged. PR31 remains untouched.

## Phase completion estimate — 2026-12-30

These are approximate implementation-scope estimates, not CI pass percentages. Exit criteria still govern completion.

| Phase | Estimate | Current state |
|---|---:|---|
| 0 — Audit and baseline | 90% | Inventory/baseline/CI evidence largely complete; targeted review and bridge contract remain. |
| 1 — Autonomous core | 75% | Bounded autonomous runtime, persistence/resume, journal and dispatch implemented; broader state evolution, budgets/tracing and host integration remain. |
| 2 — Multi-agent coordination | 80% | Delegation DAG, routing, budgets and conflict policies implemented; durable delegation and host bridge remain. |
| 3 — Persistent memory | 65% | Scoped SQLite memory and schema/audit foundations implemented; live TypeScript adapter and runtime injection remain. |
| 4 — Permissioned tools | 60% | Python policy boundary implemented; TS bridge, durable audit/approvals, immutable schemas and OS/container isolation remain. |
| 5 — Durable execution | 75% | Queue, leases, worker, dispatch, run envelopes and step journal implemented; race/operational verification and ambiguous external-side-effect reconciliation remain. |
| 6 — Rust acceleration | 0% | Not started; profiling must select a justified hot path first. |
| 7 — GPU backend | 10% | Optional backend direction agreed; contract, kernels and parity tests remain. |
| 8 — Native training/inference | 35% | CPU-native model/training/inference foundations exist; optimizer-state evolution and quality/performance improvements remain. |
| 9 — Observability/integration | 20% | Local events and audit/worker counters exist; unified tracing, metrics, adapters and E2E integration remain. |

Do not average these phase estimates into a misleading overall completion percentage. They have different scope and dependencies.


### Phase 4 security hardening follow-up — 2026-12-30

Registered tool input/output schemas are now defensively copied and recursively frozen. Mutating the caller's original schema or attempting to mutate the registered schema cannot silently weaken validation. The validator accepts the immutable tuple representation used for schema arrays. A regression test covers both mutation paths. This is a policy-integrity improvement only; it is not a sandbox and does not replace trusted host identity, durable audit, approval persistence/revocation, or the Python↔TypeScript bridge. Fresh CI is required on this head.


### Phase 5 worker resilience update — 2026-12-30

Worker hardening now includes explicit single-use lifecycle, finite lease/heartbeat/poll validation, cancellation precedence when an external cancellation races with heartbeat failure, and slot-level exception isolation with bounded poll backoff. A new process-local supervisor_errors counter and regression tests cover the recovery path where a later queued task completes after an earlier task loses heartbeat. The failed task is not marked successful; lease recovery remains at-least-once. Fresh complete CI is required on the latest head. Phase 5 remains in progress.


## Process log — 2027-01-02 (deep immutable state boundaries)

- Review found frozen dataclasses still exposed mutable nested metadata/context objects, allowing callers to mutate state after validation.
- `MemoryRecord` now deep-snapshots and freezes metadata. Its schema-v1 serializer emits detached JSON-native structures.
- `DelegationEnvelope` now deep-freezes context; serialization returns independent plain JSON structures. Mapping/tuple normalization preserves strict finite JSON validation.
- Added regression tests for source detachment, nested writes/appends, and wire-payload isolation/round-trip.
- Implementation + tests + Task 02/03 docs + task register + roadmap consolidated in commit `a2031a1c0d69458e009769b226fbb9d773f7d29e`.
- CI run `53138568327` for the previous head ended `cancelled`; it is not evidence of a pass. Repository CI and staging smoke passed on the previous head only. New-head verification is pending.
- No changes to PR31 or merged PR28/PR30 foundations. PR33 remains Draft/unmerged.
