# Quoravel Cross-Repository Synchronization

**Status:** Proposed automation design  
**Policy:** Automatic Pull Requests; no automatic merge  
**Related:** [Hybrid Repository Architecture](HYBRID-REPOSITORY-ARCHITECTURE.md), [Repository Boundaries](REPOSITORY-BOUNDARIES.md)

## 1. Objective

Keep independent Quoravel repositories compatible without copying commits between repositories or synchronizing unrelated changes.

The system proposes dependency updates through Pull Requests. It does not silently push changes to consumer default branches.

## 2. Source of truth

Each repository owns its implementation and release history. The core monorepo is authoritative for the framework packages and contracts that it publishes; an extracted repository is authoritative for its own implementation.

Do not treat the core repository's `main` branch as a shared branch for other repositories. Consumers integrate released versions or explicitly versioned artifacts, not arbitrary commits from another repository's default branch.

## 3. Update triggers

Create an update proposal only when a relevant public dependency changes, such as:
- A published package version used by a consumer.
- A versioned API/schema/protocol artifact.
- A documented minimum or maximum compatible core version.
- A security or compatibility update affecting a declared dependency.

Documentation-only, UI-only, internal refactor, and unrelated changes must not trigger downstream PRs unless they alter a declared public contract.

## 4. Proposed workflow

1. A change is reviewed and merged in its owning repository.
2. The owner publishes a versioned package, release, schema, or artifact.
3. An update detector identifies repositories declaring that dependency.
4. Automation opens or updates a branch and PR in each affected repository.
5. The PR describes the source release, dependency change, compatibility notes, and migration instructions.
6. Consumer CI runs unit, build, contract-conformance, and integration checks as applicable.
7. A maintainer reviews and merges the PR.
8. The result is recorded in the ecosystem compatibility matrix.

A failed check or unresolved conflict leaves the consumer default branch unchanged.

## 5. PR and branch safety

Automation must:
- Open PRs against the configured integration branch.
- Never push directly to a protected default branch.
- Never force-push or rewrite user commits.
- Never auto-merge by default.
- Avoid overwriting an existing human-authored PR branch.
- Update an existing bot-owned PR when safe, or create a clearly named replacement branch.
- Stop and report conflicts instead of guessing how to resolve them.
- Use least-privilege GitHub App permissions or narrowly scoped credentials.
- Avoid storing long-lived personal access tokens when a GitHub App or repository-scoped token is suitable.

## 6. Dependency and compatibility policy

- Pin or constrain dependency versions in a reproducible manner.
- Use semantic versioning where applicable; document beta/pre-release compatibility explicitly.
- Treat breaking changes as migration work, not routine dependency bumps.
- Require explicit review from owners of affected public interfaces.
- Maintain a compatibility matrix for supported core, Agent Engine, model, and inference versions.
- Keep a known-good version available for rollback.

## 7. Failure handling

| Condition | Required behavior |
| --- | --- |
| Consumer CI fails | Keep PR open or mark blocked; do not merge |
| Merge conflict | Stop automatic update and request maintainer resolution |
| Breaking change | Require migration notes and explicit approval |
| No affected consumers | Do not create a PR |
| Duplicate bot PR | Update the existing bot-owned PR when safe |
| Permission failure | Fail closed and report the missing permission |
| Source release withdrawn | Close or mark the update PR as blocked with an explanation |

## 8. Security requirements

- Use least-privilege permissions scoped to the repositories that need updates.
- Do not expose secrets in logs or PR bodies.
- Pin third-party GitHub Actions to reviewed immutable commit SHAs when workflows are implemented.
- Validate webhook/event payloads and constrain repository targets to an explicit allowlist.
- Prevent untrusted pull-request code from accessing write credentials.
- Keep audit logs for automated PR creation and updates.

## 9. Rollout plan

1. Document dependency ownership and consumer declarations.
2. Choose the first real versioned dependency update use case.
3. Implement automation for one consumer repository only.
4. Test successful update, failing CI, duplicate event, conflict, and permission-denied cases.
5. Review security and branch protections.
6. Expand to additional repositories only after the pilot is stable.

No synchronization workflow, GitHub App, token, repository permission, or branch-protection setting is changed by this document-only proposal.
