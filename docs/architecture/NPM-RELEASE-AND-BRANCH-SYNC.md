# Quoravel NPM Release and Branch Synchronization

**Status:** Proposed release policy  
**Initial channel:** `beta`  
**Initial publication scope:** Nine approved packages  
**Related:** [Hybrid Repository Architecture](HYBRID-REPOSITORY-ARCHITECTURE.md), [Cross-Repository Synchronization](REPOSITORY-SYNCHRONIZATION.md)

## 1. Current state and release boundary

The root workspace currently contains substantially more directories than the initial set of packages considered usable for public consumption. The presence of a directory or `package.json` under `packages/*` is not proof that the package is ready for npm.

The initial public npm release must be restricted to this explicit allowlist:

| Package | npm name |
| --- | --- |
| Contracts | `@quoravel/contracts` |
| Core | `@quoravel/core` |
| HTTP | `@quoravel/http` |
| UI | `@quoravel/ui` |
| Bridge | `@quoravel/bridge` |
| ORM | `@quoravel/orm` |
| Security | `@quoravel/security` |
| CLI | `@quoravel/cli` |
| Project generator | `create-quoravel` |

This list is the initial publication allowlist, not a claim that the repository contains only nine workspace packages. Additional packages may be added only through an explicit readiness review and a change to the allowlist.

The root `quoravel` workspace manifest is private and is not an npm package. Starter applications and internal packages are not published merely because they are in the pnpm workspace.

## 2. Required correction before first publication

The current repository contains a beta publishing workflow and a publisher that discovers packages by enumerating every directory in `packages/*`. The workflow's registry verification also derives its package list from that same broad directory scan.

That behavior does not match the nine-package initial publication scope. Before creating the first npm release:
- Replace implicit directory discovery with one authoritative, reviewed publication allowlist.
- Make both the publish step and post-publish registry verification consume the same allowlist.
- Validate that every allowlisted package exists, has a valid manifest, has the expected version, and can be packed and installed.
- Fail if an allowlisted package is missing or invalid; do not silently skip it.
- Do not publish non-allowlisted workspace packages.
- Keep dependency-order publication for the allowlisted packages only.
- Keep reruns safe by checking the exact package/version already present in the registry.
- Ensure beta releases use the `beta` dist-tag and never promote the version to `latest`.

The allowlist must be stored in one source of truth (for example, a checked-in release manifest) rather than duplicated independently across workflow YAML, scripts, and documentation. CI should validate that the manifest and package metadata agree.

## 3. First npm registration and beta release

The first publication is a controlled registration event, not an automatic side effect of opening or pushing a feature branch.

Before publication:
1. Confirm npm account/scope ownership for `@quoravel` and the unscoped `create-quoravel` name.
2. Confirm package names are available and that the intended publisher account controls them.
3. Configure npm Trusted Publishing/OIDC for the repository and the dedicated GitHub Actions environment.
4. Verify the workflow uses the expected repository, workflow identity, environment, and least-privilege permissions.
5. Validate package metadata, exports, declaration files, packed contents, dependency order, and generated-project installation.
6. Run the full release checks and obtain maintainer approval.
7. Publish the nine allowlisted packages at the coordinated beta version.
8. Query npm for each exact package/version and verify the `beta` dist-tag.
9. Install `create-quoravel` from the registry in a clean temporary project and run the generated project's build and smoke tests.

Do not claim registration or publication succeeded until registry metadata and a clean installation confirm it. The first beta release must not be tagged `latest`.

## 4. Version policy

- Keep the existing coordinated Changesets/lockstep version policy unless a separately reviewed decision changes it.
- Use the existing beta version format for stable beta releases, such as `0.2.0-beta.N`.
- A version bump in `@quoravel/core` or any other allowlisted package must be reflected in the release manifest and dependency graph.
- Internal packages outside the initial allowlist may continue to be versioned and tested in the monorepo, but they must not be published until approved.
- Never overwrite an npm version. A published version is immutable; publish a new version to correct a defect.

## 5. Changes from core default branch

When a reviewed change is merged into the core default branch:
1. Determine whether the change affects an allowlisted package, its public API, dependency range, or public contract.
2. If it does not, do not trigger npm publication or consumer update PRs.
3. If it does, run the release validation and publish the next approved beta version.
4. Verify registry visibility and the `beta` dist-tag.
5. Resolve consumers that directly or transitively depend on the changed package.
6. Open or update an automatic PR in each affected consumer repository, using the exact published version and including source tag/commit, release notes, and compatibility details.
7. Let consumer CI and maintainers decide whether to merge.

A change to core must not create update PRs for unrelated repositories. Dependency graph and explicit consumer declarations determine the target set.

## 6. Changes from eligible feature branches

A feature branch can contain a needed core fix before it is merged. To let consumer repositories test that change without treating it as a stable release:

- Only trusted first-party branches that pass branch policy and CI may produce preview artifacts.
- Use an immutable prerelease version that includes a branch identifier and source commit, for example `0.2.0-branch.feature-name.a1b2c3d`.
- Publish previews under a branch-specific npm dist-tag such as `branch-feature-name`; never move `beta` or `latest`.
- Limit preview propagation to consumer repositories explicitly enrolled for that branch or preview channel.
- Create clearly marked preview PRs containing the exact package version, branch, commit SHA, expiry, and rollback instructions.
- Update only bot-owned preview PRs; do not overwrite human branches or human-authored PRs.
- When the branch is merged, replace the preview dependency PR with a stable beta dependency PR.
- When the branch is closed without merge, close preview PRs and retire the branch dist-tag according to retention policy.

A branch preview is a test integration, not a release endorsement. It must never be silently promoted to a consumer's stable dependency.

Fork PRs and untrusted workflows must not receive npm publish credentials or cross-repository write credentials. Preview publishing must use a trusted workflow context and a separate environment/permission boundary.

## 7. Consumer update contract

Each consumer repository should declare:
- The Quoravel package(s) it consumes.
- Whether it tracks stable beta releases, branch previews, or both.
- The branch/environment allowed to receive update PRs.
- Required compatibility and integration checks.
- The maintainer/team responsible for review.

For every update PR, include:
- Package name and old/new version.
- Release channel (`beta` or branch preview).
- Source repository, tag/branch, and commit SHA.
- Direct/transitive dependency reason for targeting this consumer.
- Breaking-change and migration notes, if any.
- CI results and rollback version.

If the consumer does not declare the dependency, do not create a PR. If a consumer is not opted into branch previews, do not send it preview updates.

## 8. Rollback and audit

- Keep the last known-good version recorded in the consumer lockfile and compatibility matrix.
- Roll back by opening a new PR that restores the known-good version; never rewrite published versions.
- Close failed or superseded preview PRs and retire their branch dist-tags.
- Record publication, registry verification, consumer PR creation, review, and merge outcomes.
- If registry metadata is missing or differs from the expected version/tag, stop downstream propagation.

## 9. Implementation phases

1. Add and validate the single-source publication allowlist.
2. Update publisher and workflow verification to use only that allowlist.
3. Verify npm scope/name ownership and Trusted Publishing.
4. Publish and verify the first nine-package beta release.
5. Add stable release-triggered dependency PR synchronization for one consumer.
6. Add opt-in branch preview publication and PR synchronization.
7. Expand only after the pilot passes security, reliability, and rollback tests.

This document defines policy only. It does not publish packages, register npm names, add credentials, or modify release workflows.
