# Quoravel Cross-Repository Synchronization

**Status:** Proposed automation design  
**Policy:** Automatic Pull Requests; no automatic merge  
**Related:** [Hybrid Repository Architecture](HYBRID-REPOSITORY-ARCHITECTURE.md), [Repository Boundaries](REPOSITORY-BOUNDARIES.md), [NPM Release and Branch Synchronization](NPM-RELEASE-AND-BRANCH-SYNC.md)

## 1. Objective

Keep independent Quoravel repositories compatible without copying commits between repositories or synchronizing unrelated changes.

The system proposes dependency updates through Pull Requests. It does not silently push changes to consumer default branches. It must account for both reviewed changes merged into core and preview changes that exist only on an eligible core branch.

## 2. Source of truth

Each repository owns its implementation and release history. The core monorepo is authoritative for the framework packages and contracts that it publishes; an extracted repository is authoritative for its own implementation.

Do not treat the core repository's `main` branch as a shared branch for other repositories. Consumers integrate released versions or explicitly versioned preview artifacts, not arbitrary commits from another repository's moving default branch.

A package manifest, version, or public contract changed in a core branch remains attributable to that exact branch and commit. When that change is merged, the release event becomes the stable source of truth.

## 3. Update triggers

Create an update proposal when one of these events changes a dependency actually declared by a consumer:

- A package is registered/published for the first time and the consumer has opted into that package.
- A published package version changes.
- A package's public API, exports, types, runtime behavior, or peer dependency contract changes.
- A versioned API/schema/protocol artifact changes.
- A documented minimum or maximum compatible core version changes.
- A security or compatibility update affects a declared dependency.
- An eligible core branch changes one of those public surfaces and publishes an immutable preview artifact for that branch commit.

A change to `packages/core` must be analyzed against the dependency graph and consumer declarations. It must update only consumers that depend on `@quoravel/core` directly or transitively through an affected public contract—not every repository indiscriminately.

Documentation-only, UI-only, internal refactor, and unrelated changes must not trigger downstream PRs unless they alter a declared public contract.

## 4. Two synchronization lanes

### 4.1 Stable release lane

1. A change is reviewed and merged into the owning repository's protected default branch.
2. The release process validates versions and publishes the approved package/artifact.
3. The registry is queried to verify the exact version, integrity metadata where available, and intended dist-tag.
4. An update detector resolves the affected consumer repositories from their dependency declarations and the dependency graph.
5. Automation opens or updates a PR in each affected consumer repository, pinning or constraining the released version.
6. Consumer CI runs unit, build, contract-conformance, and integration checks as applicable.
7. A maintainer reviews and merges the PR.
8. The result is recorded in the ecosystem compatibility matrix.

### 4.2 Branch preview lane

1. A push or update to an eligible first-party core branch changes a publishable package or public contract.
2. CI builds and tests the changed packages and their affected dependents.
3. A trusted workflow publishes immutable preview package versions with a branch-specific prerelease identifier and a separate branch dist-tag. A preview must identify its source commit.
4. Only consumer repositories explicitly enrolled in preview synchronization receive update PRs.
5. Preview PRs are clearly marked as prerelease/experimental and include the source branch, commit SHA, package versions, and expiry/cleanup policy.
6. When the source branch changes, automation updates only its own preview PR branch if it can do so safely; it never overwrites a human-authored branch.
7. When the source branch is merged, the stable release lane opens/updates the normal beta dependency PR and supersedes or closes the preview PR.
8. When the source branch is closed without merge, its preview PR is closed and the preview dist-tag/artifact is retired according to retention policy.

Branch previews are for integration testing, not stable production dependencies. They must not move the `beta` or `latest` dist-tags. Fork-originated or otherwise untrusted code must never receive npm publish credentials or cross-repository write credentials.

## 5. Package registration and release events

The initial npm publication set is an explicit allowlist of nine usable packages, not every directory under `packages/*`. The authoritative list and release gates are defined in [NPM Release and Branch Synchronization](NPM-RELEASE-AND-BRANCH-SYNC.md).

A first publication is treated as a registration event:
- Verify the exact package name, npm scope ownership, public access, repository metadata, and trusted publisher configuration.
- Publish only after package validation and maintainer approval.
- Verify that the exact version is visible from the npm registry and that the intended dist-tag points to it.
- Emit a package-registration event so opted-in consumers can receive an update PR.

A version update is treated as a dependency event:
- Capture old version, new version, source repository, source commit/tag, and release channel.
- Resolve direct and transitive consumers.
- Create PRs only where the package is declared or its public contract is consumed.
- Include migration notes for breaking changes and compatibility information for beta releases.

## 6. PR and branch safety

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
- Keep stable and preview PRs distinguishable by labels, branch naming, and PR body metadata.

## 7. Dependency and compatibility policy

- Pin or constrain dependency versions in a reproducible manner.
- Use semantic versioning where applicable; document beta/pre-release compatibility explicitly.
- Treat breaking changes as migration work, not routine dependency bumps.
- Require explicit review from owners of affected public interfaces.
- Maintain a compatibility matrix for supported core, Agent Engine, model, and inference versions.
- Keep a known-good version available for rollback.
- Do not let a preview dependency leak into a stable release branch without an explicit maintainer decision.

## 8. Failure handling

| Condition | Required behavior |
| --- | --- |
| Consumer CI fails | Keep PR open or mark blocked; do not merge |
| Merge conflict | Stop automatic update and request maintainer resolution |
| Breaking change | Require migration notes and explicit approval |
| No affected consumers | Do not create a PR |
| Duplicate bot PR | Update the existing bot-owned PR when safe |
| Permission failure | Fail closed and report the missing permission |
| Source release withdrawn | Close or mark the update PR as blocked with an explanation |
| Preview package publication fails | Do not create consumer PRs against a missing artifact |
| Source branch closes unmerged | Close its preview PRs and retire preview references |
| Registry metadata does not match release | Stop propagation and flag the release for investigation |

## 9. Security requirements

- Use least-privilege permissions scoped to the repositories that need updates.
- Do not expose secrets in logs or PR bodies.
- Pin third-party GitHub Actions to reviewed immutable commit SHAs when workflows are implemented.
- Validate webhook/event payloads and constrain repository targets to an explicit allowlist.
- Prevent untrusted pull-request code from accessing write credentials.
- Use npm Trusted Publishing/OIDC where supported; do not expose long-lived npm tokens to untrusted jobs.
- Keep audit logs for package publication, branch preview, and automated PR creation/update.
- Bind every preview artifact to a source commit and prevent mutable branch tags from being used as the dependency identity in lockfiles.

## 10. Rollout plan

1. Document the initial npm package allowlist and verify package readiness.
2. Correct the publisher so it cannot publish every workspace directory by accident.
3. Verify npm scope ownership and trusted publishing configuration.
4. Publish the first beta release and verify registry installation end-to-end.
5. Record package-to-consumer dependency declarations.
6. Implement stable release-triggered PR synchronization for one consumer repository.
7. Add branch preview synchronization only after stable release propagation is proven.
8. Test successful update, failing CI, duplicate event, conflict, branch close, and permission-denied cases.
9. Review security and branch protections.
10. Expand to additional repositories only after the pilot is stable.

No synchronization workflow, GitHub App, token, repository permission, or branch-protection setting is changed by this document-only proposal.
