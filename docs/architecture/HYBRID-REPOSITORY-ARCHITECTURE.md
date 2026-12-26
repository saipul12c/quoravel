# Quoravel Hybrid Repository Architecture

**Status:** Proposed architecture  
**Scope:** Architecture foundation only; no source-code extraction or CI automation  
**Baseline:** `main` at `5c1318d38a5823438caf07e24683a3973c407dd1`  
**Decision:** Hybrid Monorepo + Multi-Repo with Automatic PR synchronization

## 1. Purpose

Quoravel will retain a cohesive monorepo for tightly coupled framework development while allowing independently deployable or independently versioned subsystems to live in dedicated repositories when their boundaries are proven.

This is an evolutionary architecture. It does not authorize an immediate repository split, package relocation, workflow change, or release-policy change.

## 2. Goals

- Keep framework packages, starters, generators, and their coordinated release workflow easy to develop together.
- Allow subsystems with distinct runtimes, dependencies, maintainers, or release cycles to evolve independently.
- Define explicit, versioned contracts between repositories.
- Automate update proposals through Pull Requests rather than silently changing downstream branches.
- Preserve a single coherent Quoravel ecosystem through compatibility testing and documented ownership.
- Make npm publication an explicit, allowlisted release operation rather than publishing every workspace directory.

## 3. Non-goals for this phase

- No repository is created by this document.
- No source code is moved, copied, or deleted.
- No package is republished and no package version is changed.
- No GitHub Actions workflow, secret, token, GitHub App, branch protection, or permission is changed.
- No direct push to `main` or automatic merge is introduced.
- No promise is made that every repository must update whenever the platform changes.
- No npm package is considered registered or published until its registry metadata and installation are verified.

## 4. Repository topology

### 4.1 Core monorepo

The existing `saipul12c/quoravel` repository remains the canonical home for the Quoravel framework and its coordinated TypeScript workspace:

- `packages/*`: framework packages and public package implementations.
- `starters/*`: starter templates and application scaffolds.
- `docs/*`: user, maintainer, API, and architecture documentation.
- CLI, generators, build tooling, tests, benchmarks, and shared development configuration.
- Existing `agent-engine/` source remains here until a separately reviewed extraction is completed.

The existing pnpm workspace and Changesets lockstep release policy remain authoritative for the packages currently included in that release set. The initial npm publication allowlist is deliberately narrower than the full workspace and is defined in [NPM Release and Branch Synchronization](NPM-RELEASE-AND-BRANCH-SYNC.md). A directory's presence in `packages/*` does not make it eligible for publication.

### 4.2 Candidate independent repositories

These are candidate boundaries, not repositories to create immediately:

| Candidate | Intended responsibility | Readiness |
| --- | --- | --- |
| `quoravel-agent-engine` | Python QAE runtime, agent execution, Python-specific tests and benchmarks | First extraction candidate; audit and boundary work required |
| `quoravel-models` | Quoravel-owned model architecture, tokenizer, training, fine-tuning, evaluation and model artifacts | Future; split when lifecycle and ownership are clear |
| `quoravel-inference` | Native inference runtime, execution kernels and serving interfaces | Future; split when runtime boundary is stable |
| `quoravel-integrations` | Provider adapters and independently maintained integrations | Keep in core until independent lifecycle justifies extraction |
| `quoravel-sdk` | External developer SDKs and client libraries | Keep in core until supported SDKs need independent release cycles |

The platform repository remains the integration and developer entry point. It is not the owner of every implementation that it integrates.

### 4.3 Governance and documentation

Architecture decisions, repository ownership, compatibility policy, and cross-repository release guidance are maintained in the core repository initially. A dedicated governance repository may be considered later, but is not required for the first migration.

## 5. Boundary principles

A component is eligible for extraction only when all of the following are understood:

1. It has a clear source-of-truth owner and maintainers.
2. Its public interface is explicit and documented.
3. It can build and test independently.
4. Its dependencies on core are limited to published packages, stable protocols, or documented APIs—not imports from another repository's private source tree.
5. Its versioning and compatibility policy are defined.
6. Its CI, security policy, license, contribution guide, and release process are ready.
7. The migration has a rollback and deprecation plan.

Do not extract a component solely because it has a separate folder or programming language.

## 6. Contract model

The existing `@quoravel/contracts` package is a framework package and remains governed by the current monorepo release policy. It must not automatically be treated as a universal cross-language contract repository.

Cross-repository interfaces may use:
- Published TypeScript packages for TypeScript consumers.
- OpenAPI for HTTP APIs.
- JSON Schema for language-neutral structured payloads.
- Explicit protocol and event specifications for streaming or messaging.
- Versioned Python interfaces/adapters for Python consumers.

Each contract must identify its owner, version, compatibility guarantees, and consumers. Avoid duplicating the same schema as independently maintained definitions without a generation or conformance strategy.

## 7. Versioning and compatibility

- Existing core packages retain their current versioning and lockstep policy unless a separate approved ADR changes it.
- Independent repositories may version independently once extracted.
- A release must declare the compatible core API/contract range.
- Breaking changes require an explicit migration path and compatibility window.
- Pin or constrain dependency versions; do not track another repository's moving default branch as a production dependency.
- Use release tags or published artifacts as the integration boundary.
- The first npm release is a beta release for the explicitly approved nine-package allowlist; it must not promote beta versions to the `latest` dist-tag.
- A core package registration or version change is a release event that must be reflected in every declared affected consumer through an update PR.
- Branch changes must also be visible to opted-in consumers through isolated preview update PRs; branch previews must never silently replace stable beta releases.

See [NPM Release and Branch Synchronization](NPM-RELEASE-AND-BRANCH-SYNC.md) for the allowlist, release gates, and branch behavior.

## 8. Integration model

The core monorepo consumes independent components through published packages, versioned artifacts, or documented network protocols. Local development may use workspace overrides or checked-out sibling repositories, but those overrides must not leak into release manifests.

Cross-repository integration tests should verify supported version combinations. A repository's internal refactor must not require a core release unless a public contract changes.

## 9. Migration sequence

1. Inventory the current monorepo, active PRs, package graph, runtimes, and release workflows.
2. Document repository ownership and candidate boundaries.
3. Define the initial npm publication allowlist and close the gap between the allowlist and the current all-workspace publisher.
4. Verify npm ownership/trusted publishing and publish the first beta only after all release gates pass.
5. Stabilize contracts and compatibility expectations.
6. Prepare the candidate component for standalone build and test.
7. Extract one component while preserving history where practical.
8. Integrate it through a versioned interface and validate the full ecosystem.
9. Introduce branch-preview and release-based dependency-update PRs.
10. Evaluate further extractions only after the first one is operationally stable.

## 10. Safety and rollback

- The default branch of each repository is protected by review and CI.
- Synchronization automation opens PRs; it does not force-push or merge.
- A failed update leaves the consumer repository unchanged.
- Breaking contract releases require explicit review from affected owners.
- Keep the previous known-good dependency version available for rollback.
- Do not delete the in-monorepo implementation until the extracted implementation passes acceptance checks and the cutover is approved.
- npm publication is immutable; a failed partial release must resume by verifying each package/version, not by attempting to overwrite an existing version.
- Branch preview versions use a separate prerelease identifier and dist-tag from the stable beta channel.

## 11. Acceptance criteria for this architecture phase

- The core monorepo's current workspace and release model are explicitly preserved.
- Candidate repositories and their responsibilities are documented as proposals.
- The first extraction candidate is identified without moving code.
- Contract, npm publication, branch-preview, and synchronization principles are documented.
- Only explicitly approved packages can enter the initial npm publication.
- Changes to core or eligible branches can be traced to the affected consumer repositories and produce reviewable PRs.
- No active PR scope or merged work is modified by this documentation-only change.
