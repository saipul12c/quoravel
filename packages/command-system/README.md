# @quoravel/command-system

Fondasi Universal Command System Quoravel: kontrak manifest berversi, validasi input, registry deterministic, alias/conflict detection, executor, policy authorization, approval gate, dry-run, cancellation, timeout, dan audit events.

Package ini tidak menyediakan integrasi SaaS, cloud, payment, browser, atau hardware secara otomatis. Setiap domain harus memasang provider/adapter yang benar-benar memiliki handler, kredensial, izin, dan pengujian.

## Contoh

```ts
import { CommandExecutor, CommandRegistry } from '@quoravel/command-system';

const registry = new CommandRegistry();
registry.register({
  id: 'example.echo',
  name: 'example:echo',
  version: '1.0.0',
  description: 'Echo a message',
  domain: 'example',
  owner: 'my-extension',
  input: { type: 'object', properties: { message: { type: 'string' } }, required: ['message'] },
  risk: 'read',
}, ({ message }) => ({ ok: true, data: message ?? null }));

const executor = new CommandExecutor(registry);
const plan = executor.plan('example:echo', { message: 'hello' });
const result = await executor.execute('example:echo', { message: 'hello' }, {
  policy: { authorize: () => true },
});
```

Executor menolak eksekusi secara default jika policy authorization tidak mengizinkan. Risiko destructive, financial, sensitive, dan physical memerlukan approval eksplisit. Provider wajib mengimplementasikan pembatasan spesifik domain; kontrak generik bukan sandbox OS atau sertifikasi keselamatan perangkat.

## Extension, AI, remote and device adapters

- `registerProvider` validates provider ownership and registers its commands atomically; its disposer unregisters all provider commands.
- `listCommandTools` and `executeCommandTool` expose metadata and execution for AI/workflow integrations. Tool execution still passes through the same policy engine.
- `RemoteCommandTransport` is a transport interface. Implementations must provide authentication, TLS, replay protection, timeouts and endpoint allowlists; the core does not create a network client.
- `createInterlockedDeviceHandler` requires a provider-supplied safe-state check and emergency-stop callback. It is a contract helper, not a hardware safety certification.


## HTTP API dan natural-language planning

`handleCommandApiRequest` menyediakan adapter request/response framework-neutral untuk discovery, detail, dry-run plan, dan execute. Mount di balik autentikasi, CSRF protection, rate limit, TLS, dan network policy aplikasi host. Helper ini bukan server atau authentication layer. Approval tetap berasal dari policy server-side, bukan payload pengguna.

`planCommandIntent` menerima resolver AI melalui interface provider-neutral. Resolver hanya mengusulkan command dan input; fungsi ini membuat dry-run plan dan tidak pernah mengeksekusi tindakan otomatis. Confidence rendah harus berujung klarifikasi.


## Built-in local filesystem provider

`createFilesystemProvider({ root })` registers bounded local filesystem commands:
- `filesystem:list` lists entries under the configured root.
- `filesystem:read` reads UTF-8 files under the configured root with a byte limit.
- `filesystem:create-file` creates new files only (no overwrite) and requires explicit approval.

The provider rejects absolute paths, traversal segments and symlink escapes. It does not expose arbitrary shell execution or unrestricted filesystem access. The host application remains responsible for selecting a trusted root and authorizing actors.


CLI juga menyediakan `quora command:search <kata-kunci>` untuk mencari command yang benar-benar terdaftar berdasarkan nama, domain, deskripsi, atau tag. Gunakan `--json` untuk keluaran terstruktur. Command yang belum memiliki handler tidak akan muncul sebagai command executable.


Manifest schemas are validated at provider registration. Invalid property maps, required-key references, enum definitions, incompatible constraints, malformed patterns, and cyclic schema graphs are rejected before a command becomes executable.


## Managed execution status and cancellation

`CommandExecutionManager` provides process-local `start`, `get`, `list`, and `cancel` operations for hosts that need asynchronous execution tracking. Every started command still runs through `CommandExecutor`, so authorization and approval checks are not bypassed. Completed history is bounded by `maxRecords` (default 500), and returned snapshots are defensive copies.

This manager is intentionally in-memory: records disappear on process restart and it is not a durable job queue. Production hosts needing recovery must supply persistent storage, worker coordination, ownership checks, and reconciliation for interrupted jobs.

## Managed execution API, ownership and audit

Hosts can inject a CommandExecutionManager into handleCommandApiRequest to enable:
- POST /commands/:name/start for asynchronous execution (202 response).
- GET /executions and GET /executions/:id for actor-scoped status.
- POST /executions/:id/cancel for actor-scoped cancellation.

The request's actor must come from trusted host authentication middleware, never directly from an untrusted request body. The adapter deliberately returns 404 for executions owned by another actor. It does not implement authentication, CSRF protection, rate limiting, or a network server.

The manager supports waitFor, status filters, bounded listing, global/per-actor active limits, and cancelAll for host shutdown. It is process-local and does not survive restarts.

CommandAuditStore defines the host persistence boundary. InMemoryCommandAuditStore is bounded and defensive but non-durable; use a database-backed implementation for production retention. createAuditStorePolicy(store) adapts a store to the executor's audit callback without replacing authorization or approval policy.

## Execution admission and device safety

The asynchronous start route validates the command input before accepting work and maps manager capacity exhaustion to HTTP 429. The host must supply the actor from trusted authentication context. The execution manager remains process-local; it is not a persistent queue and does not provide restart recovery.

Device interlock handlers recheck cancellation after asynchronous safe-state verification and before actuation. If cancellation arrives while actuation is in progress, the handler requests emergency stop. A failed emergency-stop callback is surfaced as `EMERGENCY_STOP_FAILED`; the core does not claim that hardware is safe if the provider cannot confirm the stop. Production drivers still require hardware-in-loop tests, independent interlocks, and a validated safe-state design.


## Signed provider provenance

Hosts can call `createProviderSignaturePayload(provider)`, `createProviderSignatureMessage(provider, metadata)` and `verifyProviderSignature(provider, signature, trustPolicy)` before registering an extension. The signed payload deterministically covers the provider ID/version and command manifests (not executable handler code); the signature message also cryptographically binds the key ID, signedAt and optional expiresAt timestamps. Verification uses Ed25519 and a host-managed public-key allowlist, including key revocation, provider scoping, key validity windows, signature expiry and maximum signature age.

A successful verification returns a SHA-256 payload digest for audit correlation. **Verification does not register, install, sandbox or execute a provider.** The host must fail closed and call `registerProvider` only after successful verification; trust roots and private signing keys must be managed outside the package. The verifier is a cryptographic admission primitive, not a complete signed package distribution system.


### Verified provider admission

For signed extensions, prefer `registerTrustedProvider(registry, provider, signature, trustPolicy)` over calling `registerProvider` directly. The helper verifies the Ed25519 signature and trust policy first, then delegates to the existing atomic registry admission path. Invalid, expired, revoked, or out-of-scope signatures return `{ ok: false, verification }` and leave the registry unchanged. A successful result includes the registration disposer and signing-key/digest metadata. Unsigned first-party providers may still use `registerProvider` only when the host's own admission policy explicitly permits that trust model.


The signer must sign the bytes returned by `createProviderSignatureMessage(provider, { algorithm: 'ed25519', keyId, signedAt, expiresAt })`. This binds validity metadata to the signature and prevents extending a signature by editing its timestamps.


## Durable SQL audit storage

```ts
import { SqlCommandAuditStore, createAuditStorePolicy } from '@quoravel/command-system';

// Pass a connected @quoravel/database SqlDriverContract (SQLite or PostgreSQL).
const auditStore = new SqlCommandAuditStore(database.connection());
await auditStore.ensureSchema(); // or create the same table through your migration system

const auditPolicy = createAuditStorePolicy(auditStore);
const result = await executor.execute('example:echo', { message: 'hello' }, {
  actor: 'user-123',
  policy: { ...authorizationPolicy, ...auditPolicy },
});
```

The SQL adapter stores each complete audit event as JSON plus indexed filter columns, uses bound parameters for both supported dialects, validates table identifiers, validates event fields on both writes and reads, rejects malformed persisted rows, and limits each read to 1–500 events. It is durable across process restarts when backed by a persistent database. Schema creation is explicit; hosts should run it through startup or migrations and must configure database access, encryption, backup, retention and access controls. The adapter does not create a database connection or replace host authorization.
