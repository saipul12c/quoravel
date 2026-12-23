# Deep Audit — Beta 3

**Audit target:** `fix/beta-3-audit-hardening` (PR #25)  
**Audit date:** 2026-12-23  
**Scope:** targeted source review of security, persistence, concurrency, authentication, payment, tenancy, queue, cache, and resilience primitives. This is a code-review snapshot, not a certification or a claim that all 239 packages have been manually audited.

## Executive summary

The workspace builds and the main CI matrix is passing, but passing build/tests does not mean every exported package is production-ready. The repository currently contains 239 package directories and 43 test files under `packages/`. Many packages are intentionally lightweight primitives or in-memory reference implementations. Their API names can look more complete than the actual guarantees they provide.

The following findings are based on direct source inspection. They should be addressed or explicitly documented before describing the affected features as production-ready.

## Confirmed correctness and security findings

### [P1] API-key records can be mutated by callers

**File:** `packages/api-keys/src/index.ts`

`issue()` returns the same mutable record object held in the manager's internal maps. `verify()` and `list()` also expose internal record objects. A caller can mutate `record.scopes` after issuance/listing and silently expand the key's permissions, or alter fields such as `revokedAt` without going through `revoke()`.

**Impact:** authorization state can be changed outside the manager's intended API.  
**Recommended fix:** keep private canonical records; deep-copy/freeze nested scope data on ingress and return detached snapshots from `issue`, `verify`, and `list`. Validate names, TTLs, and scope structures. Add regression tests proving returned objects cannot change stored authorization state.

### [P1] Connection-pool creation can exceed the configured maximum

**File:** `packages/database-pool/src/index.ts`

`acquire()` checks `size < max`, awaits `create()`, and increments `size` only after the promise resolves. Multiple concurrent callers can all pass the check before any creation completes, then each create a resource. This can exceed `max`, which is particularly dangerous when resources are database connections.

A second lifecycle edge case exists when `drain()` runs while a resource is being created: the in-flight acquisition is not tracked/cancelled and can resolve with a resource after the pool has been closed.

**Impact:** connection limits are not reliable under concurrency; resources can leak or be handed out after shutdown.  
**Recommended fix:** reserve capacity before awaiting creation, track in-flight creations, define drain-vs-acquire semantics, and test concurrent acquisition plus shutdown during creation.

### [P1] OAuth extra parameters can overwrite protocol-critical parameters

**File:** `packages/oauth/src/index.ts`

`buildAuthorizationUrl()` writes `response_type`, `client_id`, and `redirect_uri`, then applies arbitrary `extraParams` with `searchParams.set()`. An `extraParams` entry can therefore replace protocol-critical values, including `redirect_uri`, `state`, or PKCE parameters.

**Impact:** unsafe caller-supplied parameters can override the configured OAuth flow and weaken CSRF/redirect protections.  
**Recommended fix:** reserve OAuth/OIDC protocol parameter names and reject attempts to override them; add tests for reserved names and ordinary provider-specific parameters.

### [P2] Cache clear ignores the manager's key prefix

**File:** `packages/cache/src/index.ts`

`CacheManager.clear()` calls `store.clear()`, which clears the entire backing store. If multiple managers share one store but use different prefixes, clearing one manager also removes the other managers' entries.

**Impact:** unrelated cache namespaces can be invalidated unexpectedly.  
**Recommended fix:** add prefix-aware deletion to the store contract (or track keys owned by each manager) and test two managers sharing one store.

### [P2] Circuit breakers allow an unbounded half-open probe burst

**Files:** `packages/circuit-breaker/src/index.ts`, `packages/resilience/src/index.ts`

After the reset timeout, the breaker transitions to half-open, but concurrent calls can all enter `execute()` before a probe result is recorded. The implementation does not reserve a single trial slot or cap concurrent half-open probes.

**Impact:** a recovering dependency can receive a burst of requests precisely when it is least able to handle them.  
**Recommended fix:** add a configurable half-open concurrency/probe limit (default one) and deterministic concurrency tests.

### [P2] Tenant domain resolution is case-sensitive

**File:** `packages/tenancy/src/index.ts`

Domains are stored and resolved using the input string without normalizing case or trailing dots. DNS hostnames are case-insensitive, so the same tenant domain can fail to resolve when request host casing differs.

**Impact:** tenant routing can behave inconsistently depending on Host header casing.  
**Recommended fix:** normalize domains on registration and lookup (lowercase, strip a terminal dot, and validate host syntax); test mixed-case and trailing-dot forms.

### [P2] TOTP APIs accept invalid parameters

**File:** `packages/mfa/src/index.ts`

The public TOTP functions do not validate `period`, `digits`, or `window`. Invalid values can produce nonsensical codes or unexpected runtime errors. For example, a negative window skips all verification candidates; zero/negative periods or unusual digit counts are not rejected.

**Impact:** configuration mistakes can silently weaken or break MFA verification.  
**Recommended fix:** validate positive period, supported digit lengths (6 or 8 unless explicitly documented otherwise), non-negative integer window, and secret/code shape. Add boundary tests.

### [P2] Payment memory provider does not enforce payment state or amount invariants

**File:** `packages/payments/src/index.ts`

The in-memory provider accepts arbitrary amount/currency values, allows capture without checking the current state, and allows refunds regardless of whether an intent was captured. It also permits repeated refunds and refund amounts greater than the original amount.

**Impact:** it is unsuitable as a correctness model for payment lifecycle behaviour unless callers add all invariants themselves.  
**Recommended fix:** validate positive safe-integer amounts and currency format; enforce legal state transitions and cumulative refund limits. Clearly label this provider as a development/test fake, never as a real payment integration.

### [P2] Session ID fallback is not cryptographically secure

**File:** `packages/session/src/index.ts`

The fallback path in `defaultId()` uses `Math.random()` when `crypto.randomUUID` is unavailable. Session identifiers are bearer credentials and must not fall back to a predictable PRNG.

**Impact:** in runtimes without `crypto.randomUUID`, session IDs may be guessable.  
**Recommended fix:** require a cryptographically secure random source and fail closed if unavailable; do not silently use `Math.random()`.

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

- The current tree contains 239 package directories and 43 test files under `packages/`.
- Several security- and infrastructure-sensitive packages reviewed above have no package-local test file (including API keys, database pool, OAuth/OIDC, payments, passkeys, tenancy, session, uploads, and queue).
- CI coverage thresholds are useful but aggregate coverage can hide untested packages. Add package-level regression tests for the findings above rather than relying only on the global percentage.

## Audit status

This report records confirmed findings from the inspected source files. It is not an exhaustive manual review of all source files in the 239-package workspace. Each finding should be fixed with a regression test or explicitly accepted/documented before release. Beta status should remain visible, and no claim of production readiness should be made for the in-memory/reference implementations.
