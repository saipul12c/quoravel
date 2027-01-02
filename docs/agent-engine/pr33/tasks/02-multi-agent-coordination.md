# Task 02 — Multi-Agent Coordination

**Status:** IN_PROGRESS — bounded delegation, deadlines, and capability-aware routing are CI-verified on head 73d61f0; dependency-aware waves are implemented and awaiting fresh CI. Versioned delegation contracts, specialist profiles, bounded parallel dispatch, scoped JSON context, stable result ordering, partial-failure reporting, and cancellation propagation are implemented. Supervisor planning, dependency-aware waves, conflict resolution, recursion authorization, durable delegation, parent-run cancellation wiring, and host workflow adapters remain open. Per-delegation deadlines are implemented in a new unverified slice.

## Before PR33
- `AgentOrchestrator` registered agents and dispatched one `AgentTask`.
- It did not define supervisor/specialist responsibilities, correlation, scoped context, or bounded delegation.
- `@quoravel/ai-workflows` already owns generic DAG execution/retry/timeout/checkpoint behavior inside the TypeScript process.

## Implemented in this slice
- Added `qae_coordination.py` without changing `AgentOrchestrator` behavior.
- `AgentProfile` binds an existing registered agent to an explicit `supervisor` or `specialist` role and optional capability labels.
- `DelegationEnvelope` schema v1 carries delegation ID, correlation ID, parent task ID, task ID, target, description, JSON-only context, and depth.
- Serialization uses exact-field validation, duplicate-key rejection, schema-version type checks, finite-number checks, and deterministic JSON output.
- `AgentCoordinator` accepts only registered specialist targets, rejects duplicate IDs/mixed correlation batches, and enforces maximum batch size, depth, and concurrency.
- Context is validated and copied when an envelope is created and again before dispatch; each specialist receives its own task context.
- Parallel dispatch preserves input result order. Individual specialist exceptions become explicit failed outcomes while other delegations can complete.
- Cancellation is propagated rather than converted into a normal failure outcome.
- Added an optional per-delegation `timeout_seconds` deadline to the versioned envelope; expiry cancels the specialist task and becomes an explicit failed outcome. Provider-originated `TimeoutError` is kept distinct from deadline expiry.
- Added focused tests for serialization, schema rejection, invalid context, unregistered profiles, concurrency, partial failure, duplicate identity, correlation, depth, context isolation, and cancellation.
- Added `qae_coordination` to setuptools `py-modules`.

## Remaining work
- [x] Enforce capability requirements against registered specialist profiles before dispatch (CI verified on 73d61f0).
- [ ] Add supervisor policy/planning contract and policy-controlled target selection.
- [x] Add dependency-aware execution waves with missing-reference/cycle validation and fail-closed dependent skipping (fresh CI pending).
- [ ] Add deterministic conflict-resolution strategies.
- Add total run-level delegation budget shared across batches, recursion/spawn authorization, and cycle prevention.
- Add cancellation propagation from parent autonomous runs and run-wide spawn budgets.
- Add durable delegation state and idempotent recovery integrated with run envelopes and the step journal.
- Add host adapter for `@quoravel/ai-workflows`; do not rebuild its generic DAG engine in Python.
- Define cross-agent result provenance and prevent untrusted specialist output from silently changing supervisor policy.

## Acceptance
- Every delegated task is attributable to one parent/correlation ID and registered specialist.
- Active concurrency, delegation count, and depth are bounded.
- Context is isolated between specialists.
- Partial failures and cancellation are observable and deterministic.
- Duplicate work/replay is governed by durable idempotency policy before production recovery is enabled.

## Mini note
> Context: the registry could dispatch but had no coordination semantics. Finding: a small supervisor layer can reuse the existing dispatcher. Decision: add strict envelopes and bounded specialist fan-out in a separate module. Next: dependency waves, policy budgets, deadlines, durable delegation, and conflict resolution. Evidence: `tests/test_coordination.py`; Agent Engine Python CI `52234406869` (6/6), Repository CI `52234406856` (9/9), staging smoke `52234406870` (1/1).


## Ecosystem reuse audit
- `@quoravel/ai-workflows` already supplies DAG dependencies, retries, cancellation, timeout, and checkpoint/resume in the TypeScript host. PR33 will not recreate a general workflow engine in Python; the remaining work is an adapter boundary.


## Verification update — 2026-12-28

- Agent Engine Python CI `52234406869` passed all six Python/OS jobs; Linux jobs reported 336 passed, Windows jobs 335 passed plus one privileged symlink test skipped. Ruff passed in all jobs.
- Repository CI `52234406856` passed 9/9 jobs; staging smoke `52234406870` passed 1/1.
- The first bounded coordination slice (items 05–10 in `35-work-batch.md`), per-delegation deadlines, and capability-aware routing are verified on head 73d61f0. Remaining work is not implicitly completed by this gate: deadlines, dependency waves, capability routing, total run budgets, conflict resolution, durable delegation, and host adapters remain open.


## Follow-up slice — per-delegation deadlines (2026-12-28)

- Added optional positive finite `timeout_seconds` to schema-v1 delegation envelopes and strict serialization/deserialization.
- Coordinator now cancels an expired specialist call and returns a failed outcome with an explicit deadline diagnostic; provider-raised `TimeoutError` is not mislabeled as deadline expiry.
- Added regression tests for zero/negative/non-finite/boolean timeout values, timeout cancellation while another specialist completes, and provider timeout classification.
- New code/test head requires fresh Agent Engine matrix, Ruff, repository CI, and staging smoke. Do not mark this follow-up verified until all gates pass.


## Compatibility hardening — 2026-12-28

- Review caught that adding an optional timeout field to schema v1 must not reject older serialized envelopes that do not contain it.
- Deserialization now accepts the original required schema-v1 fields and treats the new timeout field as optional; unknown fields remain rejected. Added a legacy-envelope regression test.
- `DelegationOutcome` now rejects a completed result that is not an `AgentResult`, with a focused test.
- The final test file also received the required top-level spacing for Ruff. These latest source/test commits have not yet produced a confirmed full CI run; item 36 remains unchecked.


## Capability-aware delegation — 2026-12-28

- Finding: `AgentProfile.capabilities` was descriptive metadata only; the coordinator previously accepted any registered specialist regardless of the task's required capabilities.
- Added optional `required_capabilities` to delegation envelopes. It is serialized in schema v1, while remaining optional when reading older schema-v1 payloads.
- The coordinator now rejects a delegation before provider execution if the selected specialist lacks any required capability. Missing capabilities are reported deterministically in sorted order.
- Added regression coverage for round-trip, invalid/duplicate capability values, rejection before provider invocation, and successful dispatch when the specialist has the requested capability.
- Fresh Agent Engine matrix, Ruff, repository CI, and staging smoke are required. This slice is not marked verified yet.


## Dependency-aware execution waves — implementation (2026-12-28)

- Added optional `depends_on` delegation IDs to schema-v1 envelopes. Older schema-v1 payloads remain readable when the field is absent.
- Added `AgentCoordinator.delegate_waves`: validates unique IDs, known dependencies, and acyclic graph; executes ready nodes in bounded parallel waves; returns outcomes in original input order.
- A dependent whose prerequisite failed is marked failed with a `DependencyFailed` diagnostic and is never sent to its specialist.
- Added regression tests for prerequisite ordering, failure blocking, unknown dependencies, cycles, and legacy schema compatibility.
- Fresh Agent Engine matrix, Ruff, repository CI, and staging smoke are pending for this new slice.


## Run-wide delegation budget — implementation (2026-12-28)

- Added a coordinator-run total delegation budget (`max_total_delegations`, default 64), separate from the per-batch cap.
- Added read-only `delegations_used` and `delegations_remaining` counters.
- Budget and globally unique delegation/task IDs are reserved synchronously before the first await, preventing concurrent calls on one coordinator from oversubscribing the budget.
- IDs remain reserved when execution is cancelled or fails: budget accounting is conservative and does not silently recycle potentially side-effecting work.
- Added tests for budget exhaustion across separate batches, ID reuse rejection, and invalid budget configuration.
- Fresh CI is pending; this implementation is not yet verified.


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


## Deep context immutability hardening — 2027-01-02

- DelegationEnvelope recursively freezes copied JSON context, including nested mappings and arrays.
- `to_dict()` returns detached plain JSON structures; mutating a wire payload cannot alter the envelope. JSON normalization accepts immutable mapping/tuple snapshots while preserving strict JSON-only validation.
- Added regression coverage for caller-source detachment, nested mutation rejection, and serialization round-trip. Fresh full CI is required.
