# UCS repository capability inventory

> Snapshot: 2026-12-30. Branch: `feat/universal-command-system-pr34`. This is a source-tree inventory, not a claim that every package, generator, or starter is production-ready.

## Repository counts

| Inventory | Count | Enumeration rule |
|---|---:|---|
| Package directories with `package.json` | 247 | `packages/*/package.json` |
| Framework/runtime packages (excluding generators) | 136 | Package directories not named `create-quoravel*` |
| Project generator packages | 111 | `create-quoravel` and `create-quoravel-*` |
| Website starters | 10 | `starters/*/package.json` |

Complete machine-readable names: [UCS-REPOSITORY-INVENTORY.json](./UCS-REPOSITORY-INVENTORY.json).

## Executable CLI surface verified from source

**Registered built-in handlers** in `packages/cli/src/ucs.ts`:

- `new` — project creation from a starter.
- `dev` — development server.
- `build` — production build.
- `migrate` — database migration.
- `migrate:rollback` — rollback, marked destructive and approval-required.

**CLI meta-commands** in `packages/cli/src/index.ts`: `command:list`, `command:search`, `command:doctor`, `command:info`, `command:validate`, `command:plan`, `command:run`, `completion`, `version`, and `help`.

Only the five registered handlers above are executable via the built-in command registry. The larger candidate command taxonomy in the PR plan is a roadmap, not an availability claim.

## Adapter and integration evidence

| Capability | Source | Current boundary |
|---|---|---|
| Registry, manifest validation, policy executor | `packages/command-system/src/index.ts` | Local registry and host-provided policy |
| Signed provider admission | `packages/command-system/src/provider-trust.ts` and `registerTrustedProvider` | Signature verification/admission; not package installation or sandbox |
| Filesystem provider | `packages/command-system/src/providers/filesystem.ts` | Root-confined filesystem operations |
| SQL audit persistence | `packages/command-system/src/sql-audit-store.ts` | SQLite/PostgreSQL structural driver; host owns migrations, retention, backup and access controls |
| SQL queue persistence | `packages/queue/src/sql-driver.ts` | Pending job persistence; no lease/ack or exactly-once semantics |
| Database contract | `packages/contracts/src/index.ts` | Structural SQL contract |
| Database connection manager | `packages/database/src/index.ts` | Host-registered concrete drivers |

## Starter names

- `admin-app`
- `api-app`
- `auth-app`
- `backend-app`
- `blog-app`
- `default-app`
- `ecommerce-app`
- `frontend-app`
- `saas-app`
- `telwincss-app`

## Audit caveats and remaining source work

- Package/generator/starter enumeration does not verify each package's dependency health, exported API completeness, test depth, installation success, or runtime integration.
- A full owner/dependency/command-capability matrix is still required.
- Starter-level command provider registration is not yet verified end-to-end for all ten starters.
- Production adapter coverage (cloud, browser, SaaS, commerce, messaging, geospatial and hardware) remains incomplete.
- The SQL queue's `pop()` deletes a job when claimed. A crash after claim can lose that in-flight job; add a lease/ack/recovery protocol before describing it as restart-safe execution.
