# Deep Audit — Beta 3

**Audit target:** `fix/beta-3-audit-hardening` (PR #25)  
**Audit date:** 2026-12-23  
**Scope:** targeted source review of security, persistence, concurrency, authentication, payment, tenancy, queue, cache, and resilience primitives. This is a code-review snapshot, not a certification or a claim that all 239 packages have been manually audited.

## Executive summary

The workspace builds and the main CI matrix is passing, but passing build/tests does not mean every exported package is production-ready. The repository currently contains 239 package directories and 43 test files under `packages/`. Many packages are intentionally lightweight primitives or in-memory reference implementations. Their API names can look more complete than the actual guarantees they provide.

The following findings are based on direct source inspection. They should be addressed or explicitly documented before describing the affected features as production-ready.

## Confirmed correctness and security findings

### [RESOLVED IN PR #25] API-key records could be mutated by callers

**File:** `packages/api-keys/src/index.ts`

`issue()` returns the same mutable record object held in the manager's internal maps. `verify()` and `list()` also expose internal record objects. A caller can mutate `record.scopes` after issuance/listing and silently expand the key's permissions, or alter fields such as `revokedAt` without going through `revoke()`.

**Impact:** authorization state can be changed outside the manager's intended API.  
**Fix applied:** private canonical records are now detached from all returned snapshots, nested scopes are copied on input/output, and names, TTLs, and scope structures are validated. Regression tests cover caller mutation and invalid input (`packages/api-keys/src/index.test.ts`).

### [RESOLVED IN PR #25] Connection-pool creation could exceed the configured maximum

**File:** `packages/database-pool/src/index.ts`

`acquire()` checks `size < max`, awaits `create()`, and increments `size` only after the promise resolves. Multiple concurrent callers can all pass the check before any creation completes, then each create a resource. This can exceed `max`, which is particularly dangerous when resources are database connections.

A second lifecycle edge case exists when `drain()` runs while a resource is being created: the in-flight acquisition is not tracked/cancelled and can resolve with a resource after the pool has been closed.

**Impact:** connection limits are not reliable under concurrency; resources can leak or be handed out after shutdown.  
**Fix applied:** capacity is reserved before awaiting resource creation; failed creates wake queued acquisitions; resources completing after `drain()` are destroyed instead of being handed out; pool bounds are validated. Regression tests cover concurrent acquisition, async creation failure, and shutdown (`packages/database-pool/src/index.test.ts`).

### [RESOLVED IN PR #25] OAuth extra parameters could overwrite protocol-critical parameters

**File:** `packages/oauth/src/index.ts`

`buildAuthorizationUrl()` writes `response_type`, `client_id`, and `redirect_uri`, then applies arbitrary `extraParams` with `searchParams.set()`. An `extraParams` entry can therefore replace protocol-critical values, including `redirect_uri`, `state`, or PKCE parameters.

**Impact:** unsafe caller-supplied parameters can override the configured OAuth flow and weaken CSRF/redirect protections.  
**Fix applied:** reserved OAuth/OIDC parameter names are rejected in `extraParams`; provider-specific parameters remain supported. Regression tests cover reserved overrides and normal custom parameters (`packages/oauth/src/index.test.ts`).

### [RESOLVED IN PR #25] Cache clear ignored the manager's key prefix

**File:** `packages/cache/src/index.ts`

`CacheManager.clear()` calls `store.clear()`, which clears the entire backing store. If multiple managers share one store but use different prefixes, clearing one manager also removes the other managers' entries.

**Impact:** unrelated cache namespaces can be invalidated unexpectedly.  
**Fix applied:** each manager tracks the fully qualified keys it owns and clears only those keys. `MemoryStore.has()` now correctly recognizes a stored `undefined` value, and `remember()` distinguishes that from a cache miss. Regression tests cover shared stores and `undefined` values (`packages/cache/src/index.test.ts`).

### [RESOLVED IN PR #25] Circuit breakers allowed an unbounded half-open probe burst

**Files:** `packages/circuit-breaker/src/index.ts`, `packages/resilience/src/index.ts`

After the reset timeout, the breaker transitions to half-open, but concurrent calls can all enter `execute()` before a probe result is recorded. The implementation does not reserve a single trial slot or cap concurrent half-open probes.

**Impact:** a recovering dependency can receive a burst of requests precisely when it is least able to handle them.  
**Fix applied:** both `packages/circuit-breaker` and `packages/resilience` now reserve half-open probe capacity synchronously before invoking the operation. The default cap is one, configurable with `halfOpenMaxProbes`, with bounds validation and deterministic concurrency regression tests.

### [RESOLVED IN PR #25] Tenant domain resolution was case-sensitive

**File:** `packages/tenancy/src/index.ts`

Domains are stored and resolved using the input string without normalizing case or trailing dots. DNS hostnames are case-insensitive, so the same tenant domain can fail to resolve when request host casing differs.

**Impact:** tenant routing can behave inconsistently depending on Host header casing.  
**Fix applied:** domains are normalized to lowercase and stripped of a trailing dot during registration and lookup; malformed whitespace/path/query forms are rejected. Regression tests cover casing, trailing dots, and normalized duplicates (`packages/tenancy/src/index.test.ts`).

### [RESOLVED IN PR #25] TOTP APIs accepted invalid parameters

**File:** `packages/mfa/src/index.ts`

The public TOTP functions do not validate `period`, `digits`, or `window`. Invalid values can produce nonsensical codes or unexpected runtime errors. For example, a negative window skips all verification candidates; zero/negative periods or unusual digit counts are not rejected.

**Impact:** configuration mistakes can silently weaken or break MFA verification.  
**Fix applied:** period must be a positive integer; digits must be 6 or 8; timestamps must be non-negative safe integers; verification windows are limited to integers 0–10; TOTP secrets must contain at least 128 bits; malformed codes return `false`; and negative candidate counters are skipped. Recovery-code count/length and generated-secret length are bounded. Regression tests include an RFC-compatible vector and invalid boundaries.

### [RESOLVED IN PR #25] Payment memory provider did not enforce payment state or amount invariants

**File:** `packages/payments/src/index.ts`

The in-memory provider accepts arbitrary amount/currency values, allows capture without checking the current state, and allows refunds regardless of whether an intent was captured. It also permits repeated refunds and refund amounts greater than the original amount.

**Impact:** it is unsuitable as a correctness model for payment lifecycle behaviour unless callers add all invariants themselves.  
**Fix applied:** intent and refund amounts must be positive safe integers in minor currency units; currency must be a three-letter ISO-style code and is normalized to uppercase; capture is allowed only from `pending`; refunds require `captured` state and cumulative refunds cannot exceed the original amount. The provider is explicitly labelled a development/test fake. Regression tests cover invalid inputs, capture transitions, partial/full refunds, and over-refunds.

### [RESOLVED IN PR #25] Session ID fallback was not cryptographically secure

**File:** `packages/session/src/index.ts`

The fallback path in `defaultId()` uses `Math.random()` when `crypto.randomUUID` is unavailable. Session identifiers are bearer credentials and must not fall back to a predictable PRNG.

**Impact:** in runtimes without `crypto.randomUUID`, session IDs may be guessable.  
**Fix applied:** the insecure `Math.random()` fallback was removed. Session IDs now use `crypto.randomUUID()` or cryptographic random bytes, and fail closed when no secure source is available.

## Important implementation limitations (not necessarily bugs)

These packages currently provide primitives, registries, or in-memory reference implementations rather than complete production infrastructure:

- `packages/api-keys`, `packages/secrets`, `packages/sso`, `packages/passkeys`, `packages/session`, and `packages/payments`: state is in memory unless an application supplies its own persistence/provider integration. Process restart loses that state.
- `packages/passkeys`: builds WebAuthn option objects and tracks credential counters, but does not itself verify WebAuthn attestation/assertion signatures or origin/RP binding. It must not be used as a complete passkey authentication server.
- `packages/oauth` and `packages/oidc`: helpers parse/build URLs and inspect claims; they do not perform the complete token exchange, JWKS signature verification, issuer discovery over trusted HTTPS, or full OIDC validation. The OIDC source explicitly delegates signature verification to a separate JWT layer.
- `packages/tenancy`: tenant registry/context and a tenant-scoped in-memory map are not equivalent to database/schema isolation or guaranteed request-context propagation.
- `packages/multiregion` and `packages/database-replication`: selection/registry logic does not implement replication transport, health probes, write consistency, quorum coordination, or automatic failover of live database connections.
- `packages/queue`: the included driver is in-process memory. It does not provide durable delivery, cross-process workers, visibility timeouts, acknowledgement/recovery, or distributed locking.
- `packages/uploads`: validation checks browser-provided file metadata (name, size, MIME type and extension); it does not inspect file signatures, scan malware, store files, or prevent path/content attacks by itself.
- `packages/cache`: the built-in store is in-memory and does not provide distributed invalidation or stampede protection.

These limitations should be stated prominently in package documentation and examples so users do not mistake a useful primitive for a complete production subsystem.

## Test coverage observations

- The current tree contains 239 package directories. The initial snapshot contained 43 test files under `packages/`; this PR adds regression tests for API keys, database pool, OAuth, cache, and tenancy (48 package test files expected after these additions).
- Several security- and infrastructure-sensitive packages reviewed above have no package-local test file (including API keys, database pool, OAuth/OIDC, payments, passkeys, tenancy, session, uploads, and queue).
- CI coverage thresholds are useful but aggregate coverage can hide untested packages. Add package-level regression tests for the findings above rather than relying only on the global percentage.

## Audit status

This report records confirmed findings from the inspected source files. It is not an exhaustive manual review of all source files in the 239-package workspace. Each finding should be fixed with a regression test or explicitly accepted/documented before release. Beta status should remain visible, and no claim of production readiness should be made for the in-memory/reference implementations.
