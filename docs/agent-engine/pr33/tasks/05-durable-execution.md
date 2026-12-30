# Task 05 — Durable Execution and Recovery

**Status:** IN_PROGRESS — durable run persistence/resume, step journal, SQLite queue, and async worker lifecycle are implemented; current worker concurrency regression correction awaits fresh CI.

## Before PR33
- AgentOrchestrator was in-process and had no durable queue/worker ownership.
- @quoravel/ai-workflows provides in-process checkpoints and resume, but not a distributed queue with worker leases/locks.

## Completed in PR33
- Added `AutonomousCheckpoint` schema version 1 with strict JSON serialization, exact-field validation, duplicate-key rejection, and typed plan/result/evaluation snapshots.
- Added the `CheckpointStore` protocol and standard-library `SQLiteCheckpointStore`; persistence uses one row per goal ID and optimistic revision checks to reject stale writes/deletes.
- SQLite operations run via `asyncio.to_thread`, keeping blocking database calls off the event loop.
- Cross-instance persistence, revision conflicts, deletion, and invalid configuration are covered by regression tests.
- Added `AutonomousRunEnvelope` schema v1 for GoalSpec + checkpoint + remaining timeout + terminal/ready status.
- Added `RunEnvelopeStore` and separate `SQLiteRunEnvelopeStore`; it persists complete envelopes without changing checkpoint rows and uses optimistic revisions/async thread offloading.
- Added cross-instance persistence, revision conflict, deletion, and invalid-configuration regression tests.
- Neither persistence adapter is wired into runtime execution; no restart/resume or exactly-once semantics are claimed.

## To do
- [x] Define the first versioned iteration-boundary checkpoint contract and round-trip/schema rejection tests.
- [x] Define a replaceable checkpoint persistence protocol.
- [x] Implement SQLite checkpoint persistence with optimistic revision checks and async offloading.
- [x] Test checkpoint persistence across independent store instances, stale revision rejection, and deletion.
- [x] Add strict run-envelope schema v1 and round-trip/schema rejection tests.
- [x] Add separate SQLite run-envelope persistence with optimistic revisions and cross-instance tests.
- [ ] Add schema migration policy and compatibility tests before changing checkpoint fields.
- [ ] Wire checkpoint creation/loading into safe runtime iteration boundaries and implement restart/resume.
- [ ] Add worker leases/locks, idempotency keys, retry/dead-letter semantics, and cleanup.
- Reuse @quoravel/ai-workflows for local workflow checkpointing through a host adapter; implement only missing distributed durability semantics in QAE.
- Add fault-injection tests proving side effects are not duplicated.

## Acceptance
- Eligible tasks resume after process restart.
- Duplicate side effects are prevented or reconciled.
- Storage and queue backends remain replaceable.

## Mini note
> Context: local workflow checkpoints exist in the TypeScript ecosystem. Finding: distributed durability and worker leases are still missing. Decision: add only those missing semantics. Next: design state versioning and idempotency.


## Process log — 2026-12-27 (Checkpoint schema v1)

- **Before:** no typed/versioned autonomous run snapshot existed; only in-memory loop variables held observations, plan, results, evaluation, and repeated-failure guard state.
- **Finding:** persistence cannot safely be added until the serialized state has a stable version and strict parsing rules.
- **Change:** added `AutonomousCheckpoint` schema v1 for iteration-boundary snapshots, including goal ID, iteration/step counts, observations, plan, step results, evaluation, and repeated-failure detector state.
- **Validation:** exact top-level/nested fields, duplicate JSON keys, supported schema version, integer bounds, result status, and failure-signature consistency are checked. Non-JSON-safe values are rejected on serialization.
- **Tests:** round-trip, unknown-version/duplicate-key rejection, and inconsistent failure-state rejection.
- **Boundary:** this is a serialization contract only. No durable storage, worker lease, migration from earlier schemas, or runtime pause/resume is claimed.
- **Next:** define migration policy and persistence adapter contract; then wire checkpoint creation/resume at safe iteration boundaries.
- **Mini note:** Context → loop state existed only in memory; Finding → no stable snapshot contract; Decision → versioned strict JSON schema first; Next → migration + persistence adapter + runtime boundary hooks; Evidence → checkpoint regression tests.


## Process log — 2026-12-27 (CI diagnostic correction)

- **CI run:** 52063551749 failed in all six Python/OS jobs at test_autonomous_checkpoint_rejects_inconsistent_failure_state.
- **Failure detail:** test expected 'failure signature'; code raised 'checkpoint positive failure count requires a signature'.
- **Root cause:** diagnostic wording mismatch only; invalid checkpoint was rejected as intended.
- **Fix:** diagnostic now explicitly says 'requires a failure signature'; test remains strict and unchanged.
- **Verification:** pending new Agent Engine matrix and Ruff/benchmark smoke results.
- **Mini note:** Context → checkpoint invariant rejects positive count without signature; Finding → error phrase too vague; Decision → clarify message, retain regression; Next → verify all matrix jobs; Evidence → run 52063551749.


## Process log — 2026-12-27 (Ruff CI correction)

- **Finding:** all six Agent Engine jobs failed at Ruff with three E501 violations in checkpoint parsing (`qae_autonomous.py`, plan-step exact-key validation, step-result type predicate, evaluation exact-key validation).
- **Evidence:** workflow run 52064546643; the same commit's repository CI run 52064546565 (9/9 jobs) and staging smoke 52064546580 passed.
- **Change:** split the three expressions over multiple lines; no logic, schema fields, or test expectations changed.
- **Next:** require a fresh six-job Python matrix and benchmark smoke before marking Task 5 checkpoint slice verified.
- **Mini note:** Context → lint gate; Finding → long validation lines; Decision → preserve strict Ruff and reformat source; Next → rerun CI; Evidence → run 52064546643.


## Process log — 2026-12-27 (CI verification and SQLite checkpoint store)

- **CI verification:** fix head `51c528c2db2dfdee986c7b06298b9019e7c811ea` passed Agent Engine Python CI run 52066735587 (6/6 Python/OS jobs), repository CI run 52066735605 (9/9 jobs), and staging smoke run 52066735585.
- **Finding:** schema v1 was serializable but had no persistence adapter; synchronous SQLite calls must not block the async agent event loop.
- **Change:** added `CheckpointStore` protocol and `SQLiteCheckpointStore` using the standard library, `asyncio.to_thread`, one checkpoint row per goal, and optimistic revision checks for save/delete.
- **Tests:** persisted across separate store instances; verified create/update revisions, stale-write and stale-delete conflicts, deletion, missing records, and invalid in-memory database/revision inputs.
- **Boundary:** this does not add runtime checkpoint hooks, resume, worker leases, a queue, migrations, or exactly-once side-effect semantics. Those remain explicit follow-up tasks.
- **Mini note:** Context → schema v1 had no storage; Finding → a replaceable persistence seam is the next safe slice; Decision → stdlib SQLite adapter with compare-and-swap revisions; Next → runtime checkpoint boundaries and resume state design; Evidence → new tests in `agent-engine/tests/test_autonomous.py`.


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

## Process log — 2026-12-27 (SQLite run-envelope persistence)

- **Verified prior head:** `f53e66ac4f52257b783949f77ffb7743dc4957ee` passed Agent Engine Python CI run `52097312717` (6/6), repository CI run `52097312718` (9/9), and staging smoke run `52097312697`.
- **Finding:** the run-envelope schema could serialize a complete goal/checkpoint/budget contract, but it had no durable storage adapter. Reusing the checkpoint table would blur the two persistence contracts.
- **Change:** added `RunEnvelopeStore` and `SQLiteRunEnvelopeStore` with a dedicated table, async SQLite thread offloading, and optimistic revision checks for save/delete. Existing `CheckpointStore` schema/API remains unchanged.
- **Tests:** cross-instance persistence, revision progression, stale write/delete rejection, deletion/missing record, and invalid database/timeout/revision configuration.
- **Boundary:** persistence only. Runtime save/load hooks, resume controller, migration policy, worker leases, queue delivery, in-flight recovery, and idempotent side effects remain open.
- **Next:** verify all CI workflows on the new head; then design settled-boundary runtime integration without replaying completed work or silently reapproving pending actions.
- **Mini note:** Context → envelope schema lacked storage; Finding → separate lifecycle contract needed; Decision → separate SQLite table/protocol; Next → CI verification and safe runtime integration; Evidence → tests in `agent-engine/tests/test_autonomous.py`.

### CI follow-up — 2026-12-27 (run-envelope test import ordering)

- **Failure evidence:** Agent Engine run `52099434497`, Python 3.11 / Ubuntu job `161096639322`: all **252 tests passed**; Ruff then reported one `I001` import-order violation in `tests/test_autonomous.py`.
- **Root cause:** the newly added `StoredAutonomousRunEnvelope` import was placed before `StepExecutionResult`, contrary to Ruff's alphabetical ordering.
- **Correction:** reorder those two imported names only. No production code, test assertions, or lint rules changed.
- **Other workflows:** repository CI and staging smoke were still running at inspection; their results are not inferred from this failure.
- **Next:** rerun the complete six-job Python matrix, repository CI, and staging smoke on the corrected head.


## Runtime integration — settled-boundary persistence and explicit resume

- **Implementation:** `AutonomousAgentRuntime.run(..., store=...)` persists the complete run envelope after every fully settled iteration. The snapshot includes next iteration, observations/results, evaluation, failure detector, and remaining active-runtime duration.
- **Recovery:** `resume(goal_id, store=..., allow_replay=True)` restores state and continues from the next iteration using optimistic storage revision. Replay consent is mandatory because an interrupted iteration may have performed an external side effect before crashing.
- **Terminal states:** completed, repeated-failure failed, and iteration-budget incomplete are persisted as terminal. Mid-iteration cancellation, timeout, approval denial, and max-step exhaustion do not overwrite the last settled snapshot.
- **Approvals:** approval callbacks run again for replayed steps; pending approval is not persisted or silently accepted.
- **Tests:** simulated interruption after committed boundary, explicit replay gate, no replay of prior settled iteration, terminal-state rejection, and stale CAS conflict.
- **Boundary:** no exactly-once claim. Step-level intent journal, idempotency keys, worker leases, durable queue, and in-flight operation recovery remain future work.
- **Timeout policy:** remaining active-runtime duration is restored as a fresh monotonic deadline; downtime is paused.

### CI follow-up — 2026-12-27 (runtime recovery test import)

- **Failure evidence:** Agent Engine run `52102452028`; Python 3.12/Ubuntu and Python 3.13/Ubuntu each reported 253 passed and 2 failed in the new recovery tests.
- **Root cause:** tests referenced `AutonomousError` for the explicit replay gate and terminal-state rejection but omitted it from the test module's imports. The runtime assertions were not reached at those two lines.
- **Correction:** add the missing public exception import in alphabetical order. No runtime logic or test expectations changed.
- **Next:** rerun the full six-job Python matrix, repository CI, and staging smoke on the corrected head. The prior base head passed all required workflows.


## Process log — 2026-12-27 (runtime recovery CI verification and stale-revision preflight)

- **Verified head:** `a3abc380640ca1991f1908fcc41f19267f2a88c4` passed Agent Engine Python CI run `52102605415` (6/6), repository CI run `52102605431` (9/9), and staging smoke run `52102605421`.
- **Finding:** the runtime previously discovered a stale expected revision only when saving the first settled iteration. That meant planner/executor work—and potentially external side effects—could happen before the conflict was detected.
- **Change:** add a read-only store revision preflight in `run()` before entering the autonomous loop. A missing envelope is revision 0; an existing envelope must match `expected_revision`. Invalid store contracts fail before execution.
- **Regression:** stale-revision test now asserts the executor receives zero calls. This narrows the side-effect window but does not eliminate a race after preflight; worker leases and idempotency keys are still required for ownership/replay safety.
- **Verification:** this new change requires fresh CI; the preceding head is green, not this uncommitted head.
- **Scope:** PR33 only; PR28/PR30 merged code and PR31 remain untouched.


## Process log — 2026-12-27 (durable step journal)

- **Finding:** iteration-boundary envelopes still leave a crash window between an external step side effect and the next settled envelope save.
- **Change:** add a separate SQLite write-ahead step journal. Each logical step receives a stable SHA-256 idempotency key; the intent is committed before executor invocation and the result is committed immediately after the executor settles.
- **Recovery:** completed/failed journal results are reused without invoking the executor again. An existing `started` intent with no result fails closed and requires side-effect reconciliation; it is never silently replayed.
- **Atomicity:** SQLite `BEGIN IMMEDIATE` serializes intent creation and result settlement; step identity and idempotency-key reuse are checked. Settled results are immutable.
- **Boundary:** this is not exactly-once external execution. A crash after a side effect but before journal settlement leaves an ambiguous intent; safe automated retry requires executor/provider idempotency support or explicit reconciliation. Worker leases and queue ownership remain future work.
- **Tests added:** journal persistence across instances, stable intent recovery, immutable results, runtime reuse of settled steps, and fail-closed handling of unresolved intents.
- **Verification:** fresh CI required for this commit; preceding head `8a3a01c` was green (Python 6/6, repository 9/9, staging passed).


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


## Distributed worker queue — initial implementation (2026-12-27)

**Status:** IN_PROGRESS — queue primitive and focused regression suite added; runtime worker supervisor and deployment integration remain.

Implemented in `agent-engine/qae_task_queue.py`:
- Persistent SQLite queue with atomic `BEGIN IMMEDIATE` claims.
- Stable task identity and idempotent enqueue; conflicting payload reuse rejected.
- Multiple-worker claim serialization and worker ownership tokens.
- Expiring leases, heartbeat renewal, and stale-worker fencing on heartbeat/completion/failure.
- Automatic reclaim after worker lease expiry, with attempt accounting.
- Bounded exponential retry delay and explicit non-retryable failure path.
- Dead-letter transition on retry exhaustion or expired final lease.
- Dead-letter listing and explicit operator requeue.
- Persistent JSON payload/result records and queue indexes.
- Input validation for IDs, attempt budgets, lease durations, timestamps, JSON values, and list bounds.
- SQLite operations run via `asyncio.to_thread`; persistent DB required.

Regression coverage includes idempotent enqueue, identity conflicts, claim ownership,
empty/delayed queue, concurrent workers, heartbeat, stale worker rejection,
lease expiry/reclaim, result persistence, retry backoff, retry exhaustion,
non-retryable failures, dead-letter recovery, persistence across instances,
and invalid inputs.

**Delivery semantics:** at-least-once. A lease token fences stale workers from
mutating queue state, but it cannot roll back external side effects. Exactly-once
execution is not claimed. Provider idempotency/reconciliation remains mandatory
for side-effecting tasks.

**Next:** add a supervised worker loop (bounded concurrency, heartbeat task,
graceful shutdown, lease-loss cancellation, poison-task isolation), integrate
queue claims with the step journal/run envelope, and test process-level recovery.



## Supervised worker lifecycle — 2026-12-27

**Status:** IN_PROGRESS — async worker supervisor implemented; queue-to-autonomous
runtime adapter and deployment-specific process orchestration remain open.

Added `agent-engine/qae_worker.py`:
- Injected async handler contract; task payload is never executed as code.
- Bounded worker concurrency and polling loop.
- Lease heartbeat runs while a handler is active.
- Lost lease or heartbeat failure cancels the in-flight handler to fence stale work.
- Handler exceptions and invalid result shapes feed the queue retry/dead-letter policy.
- Graceful stop prevents new claims and drains active handlers.
- Single serve-loop guard prevents accidental double-start of one worker instance.

Added `agent-engine/tests/test_worker.py` with 18 test functions/parameterized
cases for successful settlement, empty queue, handler failures, invalid result
types, heartbeat renewal, lease-loss cancellation, concurrency limits, graceful
drain, external stop, duplicate serving, configuration validation, and
non-reexecution of completed tasks.

**Safety boundary:** cancellation is cooperative. A handler that ignores task
cancellation may continue an external operation after losing its lease. The
supervisor therefore does not promise exactly-once effects; handlers must use
provider-side idempotency/reconciliation. SQLite is suitable only for workers
sharing a supported local database filesystem, not as a general network queue.

**Next:** connect queue task IDs to the autonomous run/step journal identity,
define worker process health/metrics, and test abrupt process termination and
restart against a real subprocess. Do not enable automatic replay of unresolved
step intents.


## CI follow-up — worker concurrency test drain semantics (2026-12-27)

- **Evidence:** Agent Engine run `52121314294` failed on all six matrix jobs at the same test assertion; the inspected Ubuntu/Python 3.13 and Windows/Python 3.13 jobs each reported 305 passed and one failed (Windows additionally skipped the privileged directory-symlink case).
- **Root cause:** the event barrier correctly observed two simultaneous handlers, but the test immediately signaled graceful shutdown. The worker contract intentionally stops claiming new tasks after shutdown, so only the first active pair completed and the remaining three tasks correctly stayed queued. This was a test orchestration error, not a concurrency-limit violation.
- **Correction:** the regression now counts handler starts and requests worker shutdown only after all five tasks have been claimed. It still asserts the peak active handler count is exactly two and that all five queue records reach `completed`; no sleep-based synchronization or weakened assertion is used.
- **Scope:** test-only correction plus this process record. Worker shutdown semantics remain unchanged.
- **Verification:** corrected-head Agent Engine matrix, Ruff/benchmark smoke, repository CI, and staging smoke are pending. Do not mark the worker lifecycle verified until all required workflows pass.


## CI follow-up — worker claim contention and deterministic regression tests (2026-12-27)

- Failed head `454187cc9b9f8d2467311a15b90211bab456e8eb`: Agent Engine run `52126973610` failed Windows Python 3.11 and 3.12. The concurrency barrier timed out on 3.11; the 60ms heartbeat lease expired under runner scheduling on 3.12. Windows 3.13 and all Linux jobs passed. Repository CI `52126973475` and staging smoke `52126973493` passed.
- Added a per-worker async claim lock to prevent same-instance SQLite claim contention while retaining concurrent handler execution. Cross-process claims remain transactionally fenced by SQLite.
- Replaced timing-based concurrency with an explicit release barrier and an all-five-started condition; the test still asserts peak concurrency exactly two and completion of every queued task. Increased the heartbeat test timing margin without removing the requirement that the handler outlive the lease absent renewal.
- Commits: `133aebb8f7bd09e37f61e9747298a78a8decb606`, `1e91fc1c3fcddf4683f619ceb6c5283f70b3ed1c`.
- Fresh full CI for the latest head is pending; worker lifecycle remains unverified until the Windows/Linux matrix and other required workflows pass.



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


## Worker lifecycle and supervisor resilience — 2026-12-30

- Worker instances are explicitly single-use. Reusing an instance after stop/serve completion or calling serve after stop-before-start is rejected; a fresh instance is required.
- Timing configuration now rejects NaN and positive/negative infinity for lease and polling values, and rejects non-finite heartbeat intervals.
- External cancellation takes precedence over a concurrent heartbeat exception. A heartbeat failure still propagates when it is the cause of execution cancellation; an independently cancelled process_one remains CancelledError.
- A single slot's queue/lease exception is now isolated inside the supervisor loop. It increments the process-local supervisor_errors counter, waits for the configured poll interval, and continues serving sibling/next tasks instead of tearing down the whole supervisor.
- Regression tests cover cancellation-vs-heartbeat ordering, non-finite timing inputs, and processing a later task after an earlier slot loses heartbeat.
- Queue semantics remain at-least-once. The failed task's lease is not converted to success; it remains subject to lease expiry/recovery. This does not provide exactly-once external side effects.
- Fresh full Agent Engine matrix, repository CI, and staging smoke are required before this slice is marked verified.


### Race-free heartbeat failure propagation — 2026-12-30

- Review found a scheduling race: process_one could observe handler cancellation before the heartbeat task had completed raising its lease/SQLite error, then cancel/gather the heartbeat and accidentally suppress the originating error.
- The heartbeat path now records the exception in a shared per-task error list before cancelling the handler. process_one can therefore propagate the exact heartbeat/lease error without depending on which task gets scheduled first.
- An independent caller cancellation still takes precedence and remains CancelledError.
- The cancellation race and supervisor continuation regressions remain in the required fresh CI gate.
