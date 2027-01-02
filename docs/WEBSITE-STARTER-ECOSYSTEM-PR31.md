# PR #31 — Composable Website Starter Ecosystem

## Goal

Build a safe, composable Quoravel website-starter ecosystem. Users must be able to discover, preview, add, compose, update, inspect, diagnose, and safely remove starters and compatible packages without damaging unrelated components, user edits, or user data. Add at least 30 genuinely new, independently scaffoldable website starters beyond the audited existing catalog.

## Isolation contract

- Work only on `feat/composable-website-starters-pr-31`, branched from `main`.
- Do not cherry-pick, merge, rebase, reset, or push to PR #28 or PR #30 branches.
- Do not edit QAE/native model, tokenizer, training, inference, or PR #28-owned files.
- Do not edit PR #30-owned AI package files or its branch. Consume only stable public contracts available on `main`; if unavailable, use a narrow adapter or defer integration.
- Do not modify `main` directly. Keep this PR Draft until its own quality gates pass.
- Minimize commits: group coherent changes and avoid cosmetic or unnecessary commits.

## Scope and architecture

1. **Repository inventory and boundaries:** Phase 0 has now been audited against `main` commit `9ba9ee437eb6b7848ebc42e15243e7baef8dd42d`. The verified inventory is recorded below and in `docs/WEBSITE-STARTER-CATALOG-PR31.json`; continue checking new files and PR #28/#30 ownership before each implementation milestone.
2. **Compatibility and dependency intelligence:** versioned compatibility metadata for Quoravel/runtime/framework/Node/package manager; required, optional, peer and shared dependencies; provided/required capabilities; conflicts/replacements; semver ranges; compatibility matrix; deterministic dependency graph; cycle, route, config, asset, migration and runtime collision detection; actionable conflict resolution.
3. **Manifest and registry contracts:** validated, versioned manifests with stable IDs, versions, capabilities, dependencies, environment requirements, routes, config namespaces, migrations, assets, scripts and lifecycle declarations. Registries for website starters, packages, feature modules, integrations, themes/design systems, and templates. Registry entries need provenance, integrity metadata, compatibility declarations and safe update policy.
4. **Transactional composition/lifecycle engine:** deterministic preflight and preview, staged changes, validation, atomic commit and rollback. Add/remove/update/inspect/doctor operations; project manifest and reproducible lockfile; multi-starter composition; dependency reference counting; idempotency; explicit package-manager integration. Never execute arbitrary manifest-provided shell commands.
5. **Safe uninstall and user-data protection:** ownership manifest and generated-file hashes; drift detection; preview and backup before destructive operations; preserve user-modified files; remove only resources owned by the selected component; retain shared dependencies while referenced; never delete application data or perform destructive database rollback automatically. Failed operations must restore the prior project state.
6. **Database and migration management:** per-component migration namespaces, dependency ordering, schema/table collision detection, version tracking, preflight, backup/restore guidance, reversible code-level migrations where safe, and explicit operator confirmation for destructive data operations. Uninstall removes registrations/owned code but preserves user data by default.
7. **Installation modes and project composition:** standalone starter, composition of multiple starters, and separately installable feature/package modules. Provide installation preview, profiles, optional feature toggles, composition export/import, lockfile reproducibility, and offline-capable local registry/cache where feasible.
8. **CLI and developer experience:** `quoravel starter list/info`, `quoravel add`, `remove`, `update`, `inspect`, and `doctor`; preview/dry-run; explain dependency graph and file changes; report conflicts and safe resolutions; distinguish package installation from runtime registration.
9. **Starter catalog:** add the 30 new starters below, after auditing and de-duplicating against actual repository content. Each must be genuinely domain-specific and independently scaffoldable/buildable, not a renamed generic preset.
10. **Quality and release:** consistent architecture; responsive and accessible UI; loading/error/empty states; secure backend validation; schema/migrations and API contracts where applicable; README, env example, configuration and deployment guidance; unit/integration/smoke tests; clean scaffold/build path. Define Basic/Standard/Advanced tiers honestly—do not present a scaffold as a complete enterprise product.

## Phase 0 audit — verified repository baseline

**Audit source:** repository tree and source files on `main` at commit `9ba9ee437eb6b7848ebc42e15243e7baef8dd42d` (2026-12-26). This audit records repository facts, not assumptions based on the proposed starter list.

### Actual application starters

There are exactly **10 directories** under `starters/`:

| Directory | Verified role from package metadata | Current baseline treatment |
| --- | --- | --- |
| `admin-app` | Admin dashboard | Existing; do not recreate |
| `api-app` | REST API with bearer tokens, validation and pagination | Existing; do not recreate |
| `auth-app` | Authentication: register, login, account and password change | Existing; do not recreate |
| `backend-app` | Backend-only JSON API, ORM and migrations | Existing; do not recreate |
| `blog-app` | Full-stack blog with public pages and admin editor | Existing; do not recreate |
| `default-app` | General-purpose Quoravel application template | Existing foundation; do not count as a domain starter |
| `ecommerce-app` | E-commerce catalog, cart, checkout and orders | Existing; do not recreate |
| `frontend-app` | Frontend-only SSR and hydrated UI starter | Existing; do not recreate |
| `saas-app` | SaaS teams, members, plans and billing pages | Existing; do not recreate |
| `telwincss-app` | Frontend starter integrated with Tailwind CSS 4 | Existing styling variant; do not count as a separate business-domain starter |

The previous ten conceptual labels have therefore been replaced by the actual directory names and roles. The 30-new-starter target must be measured against these actual directories, not the provisional labels.

### Package and generator inventory

- `packages/` contains **239 package directories** in total.
- The existing repository audit records **128 implementation packages** and **111 creator/generator-family packages**.
- The 111 creator/generator-family packages comprise 109 project generators, one umbrella `create-quoravel` package, and one `create-quoravel-cli` installer.
- The presence of a `create-quoravel-*` package does **not** prove a domain-complete starter exists. The prior ecosystem audit inspected representative generators and found that many produce a generic starter plus preset metadata; generated README/metadata explicitly labels `preset-metadata-only` when domain behavior is not scaffolded.
- Accordingly, existing generator names are **overlap signals and reusable starting points**, not automatically completed website starters and not automatically disqualifying the corresponding new domain starter. Before counting any new starter, verify its generated routes, domain data model, workflows, UI, validation, tests and clean build.

### Relevant reusable foundations already on main

| Existing package | Verified current responsibility | Gap relative to PR #31 |
| --- | --- | --- |
| `@quoravel/manifest` | Validates/parses/merges application manifest fields: name, version, description, providers, modules, extensions and metadata | Not yet a starter/package manifest with dependency constraints, capabilities, routes, migrations, ownership or lifecycle |
| `@quoravel/registry` | Generic in-memory keyed registry for values/factories | Not a remote/discoverable starter registry, version resolver or provenance/integrity store |
| `@quoravel/scaffolding` | Registers templates and interpolates variables into an in-memory list of output files | Does not itself perform safe filesystem writes, ownership tracking or uninstall |
| `@quoravel/schematics` | In-memory file tree, create/update/delete diff and transformation rules | Does not itself commit filesystem transactions or provide crash-safe rollback |
| `@quoravel/cli` | `quora new`, dev, build and migration command foundations; `new` copies a located starter and optionally runs package installation | No verified starter add/remove/update/inspect/doctor lifecycle command set |
| `@quoravel/create-quoravel` | Shared project-scaffold runner with path containment checks, template copying, manifest rewrite and optional dependency installation | Generator runner is not a composable installed-component lifecycle manager |

These packages should be evaluated and reused through their current public contracts where appropriate. Do not duplicate their existing responsibilities, but do not assume their names imply capabilities they do not currently implement.

### Toolchain and current validation baseline

- Workspace package manager: pnpm `9.15.4`.
- Runtime requirement: Node.js `>=20`.
- Workspace globs: `packages/*` and `starters/*`.
- Root package version: `0.2.0-beta.3`; TypeScript development dependency: `^5.7.2`.
- Existing scripts include build, Vitest, Playwright E2E, typecheck, lint, package checks, release smoke, ecosystem inventory and module compatibility audits.
- Existing Playwright starter coverage exercises eight UI starters; API/backend checks and root starter tests exist separately. This is a useful baseline, not evidence that all ten starters pass every future PR #31 quality gate.

### Candidate overlap map — generator names are not proof of complete starters

The following proposed domains have related generator/preset names already in the repository and therefore require a domain-functionality audit before implementation/counting: portfolio, documentation, knowledge base, forum, community, news/publishing, LMS/e-learning, course platform, restaurant, hotel, booking, travel, real estate, marketplace, CRM, project management, task management, helpdesk/support center, inventory, analytics/BI/reporting/dashboard analytics, directory and membership.

Other proposed domains such as podcast publishing, video library/streaming catalog, ticketing, webinar management, conference speaker/schedule portal, subscription-box commerce, job board/recruitment, nonprofit donations and a distinct social network have no direct exact-name application starter in the ten actual starter directories. Similar generator names must still be checked for functional overlap.

### PR isolation check

At this audit checkpoint, PR #31 changes only its plan document. Its changed-file list has **zero filename overlap** with the current changed-file lists of PR #28 and PR #30. This is a point-in-time check; repeat it whenever PR #31 adds files. No PR #28/#30 branch or file has been modified.

### Phase 0 outcome and next work

- [x] Enumerate actual starter directories and their package manifests.
- [x] Count implementation packages and creator/generator-family packages using the repository audit.
- [x] Inspect manifest, registry, scaffolding, schematics, CLI and shared generator responsibilities.
- [x] Record toolchain, workspace globs and existing test/CI foundations.
- [x] Check current PR #28/#30 changed-file boundaries against PR #31.
- [ ] Build and validate the complete machine-readable starter catalog as implementation metadata evolves.
- [ ] Enumerate and functionally audit all 109 project generators; classify each A/B/C/D and record evidence in the catalog.
- [ ] Inspect every candidate generator's generated output before deciding whether it can be upgraded/reused or whether a genuinely new starter is required.

**Decision:** reuse the existing scaffold/manifest/registry/schematics/CLI foundations selectively, then extend them with the missing versioned component contract, compatibility/dependency resolver, safe filesystem transaction and lifecycle layer. Do not create a parallel framework or count metadata-only presets as completed starters.

---

## New website starters (30 minimum)

### Content, publishing, and community
1. Portfolio & Personal Brand
2. Documentation Portal
3. Knowledge Base
4. Discussion Forum
5. Online Community
6. Newsletter & Publication
7. Podcast Website
8. Video Library / Streaming Catalog

### Learning and events
9. Learning Management System (LMS)
10. Online Course Marketplace
11. Event Management & Ticketing
12. Webinar & Virtual Events
13. Conference Schedule & Speaker Portal

### Commerce and bookings
14. Restaurant & Food Ordering
15. Hotel & Accommodation Booking
16. Appointment & Service Booking
17. Travel Agency & Tour Booking
18. Real Estate Listings
19. Classifieds & Marketplace
20. Subscription Box Commerce

### Business and operations
21. Job Board & Recruitment
22. Customer Relationship Management (CRM)
23. Project & Task Management
24. Helpdesk & Customer Support
25. Inventory & Warehouse Management
26. Business Analytics & Reporting
27. Directory & Local Business Listings

### Public services and specialized portals
28. Nonprofit & Donation Platform
29. Membership & Association Portal
30. Social Network & User Profiles

**Counting rule:** a generator package or preset label is not counted as an existing complete website starter unless its generated output contains tested domain-specific routes, data model, workflows, UI and validation. The candidate overlap map in the Phase 0 audit is mandatory input to the detailed starter design review. Potential future expansion (not part of the 30 minimum; audit for overlap before adoption): healthcare/clinic, school/university, banking, insurance, legal services, government services, restaurant reservation, fitness/gym, property management, logistics/delivery, fleet, manufacturing, ERP, POS, survey/form builder, link management/URL shortener, and crowdfunding.

## Expanded delivery phases — generator modernization + starter ecosystem

The original scope and completed Phase 0 audit remain in force. This roadmap extends the same PR; it does not replace the existing starter, package-composition, lifecycle, security, or 30-new-starter commitments.

- **Phase 0 — Repository baseline (completed):** inventory the 10 actual starter directories, 109 project generators, creator/installer packages, reusable contracts, toolchain, test baseline, and PR #28/#30 boundaries.
- **Phase 1 — Full generator audit and classification:** enumerate all 109 generators individually; inspect source, templates, generated output, dependencies, commands, domain behavior, tests, documentation, compatibility, and overlap. Assign evidence-backed status A/B/C/D using the classification below. Record findings in the machine-readable catalog. Do not infer completeness from package names.
- **Phase 2 — Generator contract and standardization:** define versioned generator metadata and a consistent input/output contract; standardize validation, defaults, file naming, dependency declaration, runtime/framework compatibility, error reporting, reproducibility, provenance, and generated project metadata. Preserve existing public CLI/API behavior where possible and document migration for unavoidable breaking changes.
- **Phase 3 — Generator modernization:** improve all 109 generators to the agreed baseline. Complete missing domain behavior for metadata-only generators where that generator is intended to represent a domain; consolidate true duplicates behind shared implementations/configuration where safe; repair broken/obsolete generators with an explicit migration or deprecation path. No generator is silently dropped. All 109 receive an audited disposition and a verification record, even when consolidation/deprecation is the correct outcome.
- **Phase 4 — Starter and component contracts:** versioned StarterManifest/ComponentManifest, registries, compatibility matrix, capabilities, semver dependency resolver, deterministic dependency graph, conflict detection, lockfile, and links between generators and starter/package/module/theme/integration catalogs. Extend existing Quoravel contracts instead of duplicating them.
- **Phase 5 — Safe lifecycle and composition engine:** preview/dry-run, transactional add/remove/update, ownership and drift tracking, rollback, shared dependency reference counting, migration/data protection, safe uninstall, and composition profiles.
- **Phase 6 — CLI and developer experience:** generator discovery/info/validate/scaffold commands plus starter/package add/remove/update/inspect/doctor workflows; explain planned file/dependency changes and compatibility conflicts before mutation.
- **Phase 7 — Website starter expansion:** deliver at least 30 genuinely distinct, domain-specific starters beyond the verified existing starter baseline. Reuse modernized generators where appropriate, but do not count a generator or metadata-only preset as a complete starter.
- **Phase 8 — Cross-ecosystem verification:** clean scaffold/install/typecheck/build/test/smoke checks for all 109 generator dispositions and every new starter; composition, security, reproducibility, compatibility, migration, offline-cache (where supported), and staging checks.

### Required disposition for every project generator

Every one of the 109 generators must end Phase 3 with one documented, reviewed disposition:
- **A — Production-ready:** generated project already has the promised domain behavior and passes the quality baseline; retain and harden.
- **B — Partially implemented:** meaningful domain implementation exists; complete missing workflows, validation, UI, data model, docs, and tests.
- **C — Metadata/preset-only:** output is effectively generic or only changes labels/configuration; implement genuine domain behavior if that generator is intended to represent a domain, or explicitly reclassify it as a generic preset rather than claiming a complete domain starter.
- **D — Duplicate, obsolete, or broken:** determine overlap and usage; consolidate, repair, deprecate, or replace with a documented compatibility/migration path. Do not silently delete or strand existing consumers.

Classification is evidence-based and may be revised after inspecting actual generated output. A generator can be useful without being a website starter; not every generator must become a separate domain product.

### Generator quality gates

For each generator, record source path/package ID, purpose, category, current status, target disposition, supported Quoravel/runtime/framework/Node/package-manager ranges, direct and peer dependencies, input schema/defaults, output file inventory, routes/data models/workflows/UI/validation actually generated, scripts/commands, security-sensitive behavior, documentation, test coverage, scaffold result, build/typecheck/test result, known limitations, overlap links, migration/deprecation notes, and evidence/last-audited revision.

Where technically applicable, verify the generated project in a clean temporary workspace: scaffold from documented inputs, install using the supported package manager, run typecheck, build, unit/integration tests, and a smoke test. Domain generators must also verify their advertised routes, data model, workflows, UI, and validation. If an automated check cannot run, record why and mark it unverified—not passed.

Shared generator foundations may reduce duplicated code, but each generator must retain an explicit stable identity, documented inputs, compatibility declaration, and independently testable expected output. Do not force unrelated generators into one abstraction merely to reduce package count.

### Backward compatibility and safety

- Preserve current generator package names, entry points, documented commands, and output contracts where feasible.
- For breaking changes, provide migration guidance, compatibility aliases or a deprecation window where appropriate.
- Never overwrite user-owned files without preview and explicit policy; detect path traversal and unsafe template output.
- Do not execute arbitrary shell commands embedded in generator metadata. Dependency installation is a separate, explicit, reviewable operation.
- Keep generated secrets out of source control; use safe environment examples and validation.
- Pin or constrain dependencies honestly, verify package provenance/integrity where available, and make output reproducible through manifests/lockfiles.
- Keep generator modernization independent of PR #28 native AI runtime and PR #30 AI package ownership; consume only stable APIs on `main`.

### Machine-readable audit status

The catalog records the verified total of 109 generators and the required per-generator audit fields. Individual records must be populated from repository evidence during Phase 1; aggregate status counts remain pending until all 109 have actually been enumerated and classified. Do not fabricate generator names, classifications, test results, or completion counts.

## Required test scenarios

- Install A + B, remove A, and verify B and shared dependencies still work.
- Update A while B is installed; reject incompatible dependency versions before mutation.
- Detect cycles, missing capabilities, incompatible framework/runtime versions, route/config/asset/schema collisions.
- Preserve manually modified files during update/uninstall; preview and back up before replacement.
- Simulate partial failure at each transaction stage and verify rollback.
- Repeat install/update/remove to prove idempotency and lockfile reproducibility.
- Test shared dependency reference counts and many-starter compositions.
- Verify migrations do not silently delete production data.
- Test malicious manifests, path traversal, unsafe scripts, secret leakage, provenance and integrity checks.
- Test offline registry/cache behavior where supported.

## Priority

- **P0:** repository audit, compatibility contracts, manifest/resolver, transactional operations, ownership/user-edit protection, migration/data safety.
- **P1:** CLI/preview, conflict diagnostics, 30 starters, composition and compatibility tests.
- **P2:** visual dependency graph, profiles, feature modules, export/import and offline registry.
- **P3:** broader publisher/marketplace ecosystem, only after registry security and quality gates are mature.

## Definition of Done

- [ ] Actual starter inventory is documented and duplicate-free.
- [ ] All 109 project generators have an individual audit record, evidence-backed classification, target disposition, and documented compatibility/migration decision.
- [ ] All retained generators meet the standardized contract and have clean scaffold/build/typecheck/test evidence or explicitly documented unverified gaps.
- [ ] Duplicate/obsolete/broken generators have a reviewed consolidation, repair, deprecation, or migration outcome; none are silently removed.
- [ ] Existing generator public interfaces and consumer projects remain compatible or have a documented migration path.
- [ ] Manifest schema, machine-readable catalog, registries and compatibility matrix are validated.
- [ ] Resolver detects dependency, capability, version and resource conflicts with actionable diagnostics.
- [ ] Add/remove/update are transactional, idempotent, ownership-aware and rollback-tested.
- [ ] Shared dependencies remain while referenced; user edits and user data are preserved.
- [ ] Migration ordering, backup and non-destructive uninstall policies are tested.
- [ ] CLI, preview/dry-run, inspect and doctor are documented and tested.
- [ ] At least 30 genuinely new starters exist beyond the verified baseline and each scaffolds/builds independently.
- [ ] Representative compositions work; incompatible compositions fail safely.
- [ ] Security, integrity, clean-install, CI and staging smoke tests pass.
- [ ] PR #31 contains no PR #28/#30-owned files; their branches and PR metadata remain untouched.
- [ ] PR remains Draft until all its own gates pass; no automatic merge or publication.

## Delivery strategy

Implement in coherent milestones on this isolated branch. Keep commits minimal. Report actual completed counts, changed files, test evidence and remaining gaps; never mark a planned feature complete prematurely.


## Phase 1 — generator inventory and static source audit (partial)

**Audit revision:** `main` at `9ba9ee437eb6b7848ebc42e15243e7baef8dd42d` (2026-12-26).

### Verified inventory

- Enumerated all **109** project generator package directories under `packages/create-quoravel-*`, explicitly excluding `create-quoravel-cli` (the CLI installer) and the umbrella `create-quoravel` package.
- All 109 generator package roots contain `package.json`, `README.md`, `CHANGELOG.md`, and `bin/index.js`.
- No package-local `src/`, `test/`, or `template/` directory was found in the 109 generator package roots.
- All 109 use the shared `create-quoravel/scaffold` entry point.
- **100 generators** pass `starterName: 'default-app'`, a `templatePackage: 'create-quoravel'`, and preset metadata. Their domain feature lists are descriptive metadata; the generator wrapper does not scaffold domain-specific routes, models, workflows, or UI.
- **9 generators** select existing dedicated starter templates: `admin-app`, `api-app`, `auth-app`, `backend-app`, `blog-app`, `ecommerce-app`, `frontend-app`, `saas-app`, and `telwincss-app`.

### Preliminary classification

| Finding | Count | Preliminary disposition |
| --- | ---: | --- |
| Generic `default-app` + preset metadata | 100 | C — metadata/preset-only |
| Dedicated existing starter wrapper | 9 | Unclassified until generated output and quality gates are verified |
| Total enumerated | **109** | Static inventory complete |

This is a **static source classification**, not a production-readiness result. The nine dedicated-starter generators are not automatically classified A: their generated projects still need clean scaffold, install, typecheck/build, tests, smoke tests, and domain-behavior validation. The 100 generic preset wrappers must either gain genuine domain behavior or be clearly retained as generic presets; they must not be counted as complete domain starters.

### Verification correction: preset status inference is already implemented

An earlier static-audit note incorrectly described the README status fallback as a live defect. Follow-up inspection of `packages/create-quoravel/lib/scaffold.js` shows that `scaffold()` derives `implementationStatus` from the effective starter before calling `writePreset()`:

- `default-app` becomes `preset-metadata-only`.
- A dedicated non-default starter becomes `starter-backed`.
- Explicit frontend/backend stack selection becomes `stack-template-only`.

The shared test file `packages/create-quoravel/test/scaffold.test.ts` already asserts both the generic `default-app` and dedicated `blog-app` cases, including generated metadata and README wording. Therefore **do not implement the previously proposed fallback fix or duplicate these tests**. The earlier defect claim is superseded and must not be treated as an open issue.

The 100 generic wrappers remain correctly classified as preliminary C because their effective full-stack starter is `default-app`; the status label is already generated conservatively. This does not make their domain feature lists functional. Remaining work is to verify the actual generated files and behavior, then improve those wrappers or convert them into honest generic presets.

### Remaining Phase 1 work

- [x] Enumerate all 109 package identities and entry-point paths.
- [x] Inspect shared scaffold implementation and representative/all wrapper structure.
- [x] Record preliminary generic-vs-dedicated starter mapping in the machine-readable catalog.
- [x] Run packed-artifact scaffold smoke for all 109 generator executables through the existing release-smoke CI; [ ] record complete per-generator file/route/model/workflow inventory and validate domain behavior.
- [ ] Inspect README/package metadata, package scripts, dependency ranges, and compatibility for every generator.
- [x] Verify shared scaffold implementation-status inference and existing regression tests; record correction to prevent duplicate work.
- [ ] Run scaffold, install, typecheck, build, test, and smoke checks; record actual results and logs.
- [ ] Identify duplicates/overlaps and choose keep, complete, convert-to-generic, consolidate, repair, or deprecate disposition.
- [ ] Reconcile the 30-new-starter roadmap against verified generated behavior, not generator names.

**Phase 1 status: partial.** Static inventory and preliminary source classification are complete. The existing release-smoke CI has dynamically scaffolded all 109 published generator executables and verified generated manifests/dependency versions (see the 2026-12-26 evidence below). Per-generator build/typecheck/unit tests and advertised domain-behavior verification remain pending; the scaffold smoke must not be overstated as full domain validation.


### Audit log and repeat-work prevention

| Finding / decision | Evidence | Required future action |
| --- | --- | --- |
| 109 generator wrappers are not 109 domain-complete applications | Static entry-point mapping: 100 use `default-app`; 9 use dedicated starters | Validate generated output before any production/domain-complete claim |
| Generic preset status is already conservative | Shared scaffold derives `implementationStatus` from effective starter; `scaffold.test.ts` covers default and dedicated starter | Do not reimplement or duplicate this fix/test |
| Static mapping is not full domain validation | Existing release-smoke dynamically scaffolds all 109 packed executables and validates manifests/dependency metadata; it does not independently build/test all 109 generated apps or verify all advertised domain features | Reuse the existing matrix; add only missing domain assertions and keep per-generator build/typecheck/test/domain checks pending |
| CI and staging smoke passed for commit `42a60aff75e67a4e279f13123f8bb324fd00607f` | GitHub Actions runs for that commit: CI and Staging smoke both concluded success | Treat this as baseline CI evidence only; recheck CI after every code change |

Update this log whenever a material finding changes the plan, implementation, classification, or acceptance criteria. Supersede incorrect findings explicitly; never leave contradictory active instructions.

## Post-PR #30 merge baseline refresh (2026-12-26)

PR #30 was merged into `main` at `f41d49d2b2236c2e70da09d435281bb0e9d375fd`. This is the current baseline for subsequent PR #31 work. The earlier Phase 0 figures remain a historical snapshot from `9ba9ee437eb6b7848ebc42e15243e7baef8dd42d`; they are not the current package totals.

Verified against the merged `main` tree:
- `packages/`: **246 directories** — **135 implementation packages** and **111 creator/generator-family packages** (109 project generators, one umbrella creator, one CLI installer).
- `starters/`: **10 directories**, unchanged.
- PR #30 added seven implementation package directories: `ai-connectors`, `ai-rag`, `ai-vector-stores`, `provider-anthropic`, `provider-google`, `provider-ollama`, and `provider-openai-compatible`.
- The PR #31 changed-file list remains exactly the two PR #31 documentation files. Filename intersection with PR #30's 105 changed files and PR #28's 61 changed files is empty in both cases.
- PR #31 remains open, Draft, and reported mergeable by GitHub. Its CI and staging smoke workflows for head `ec116f0bbd646d7f01667e5d90856fda929ad818` both completed successfully; these are historical head checks, not a substitute for rerunning checks after future changes.

**Isolation decision:** do not cherry-pick or modify PR #30. Its merged packages are now part of the shared `main` baseline, but PR #31 must consume them only where a stable public contract is relevant. The seven AI package additions are outside PR #31's website-starter scope; do not duplicate their implementation or add AI-package files to PR #31. Continue to check filename ownership and semantic scope before each milestone.

**Count correction:** the historical 128 implementation / 239 total package figures are superseded for current planning by 135 / 246. Generator counts remain unchanged at 109 (111 creator/generator-family directories).


### Dynamic scaffold verification discovered in existing CI (2026-12-26)

A source audit of `scripts/release-smoke.mjs` found that the repository already runs a real packed-artifact matrix for every project generator. This is not merely a static inventory check:

- It packs every `create-quoravel-*` generator package, installs the resulting local tarballs, and executes every published generator binary.
- It creates one generated project per generator in a clean temporary directory.
- It verifies generated package manifests contain no unresolved `workspace:` dependency ranges and that internal Quoravel dependency versions match the release version.
- For wrappers that write preset metadata, it checks the implementation status is one of the supported honest labels and that the generated README explains implementation status.
- It separately exercises the umbrella creator, CLI installer, and a full consumer-app build/migration/HTTP health/SSR smoke.

**Evidence:** GitHub Actions CI run [51890541873](https://github.com/saipul12c/quoravel/actions/runs/51890541873), job **Clean install & scaffold release smoke test** (job ID `160430804088`), completed successfully on PR #30 head `83e7d10e906c97b3ff61cc05bac6214d5cce37f3`. Its log ends with: `Release smoke test berhasil: 109 preset generator + create-quoravel umbrella + create-quoravel-cli installer...`. The same CI run's E2E job also passed. The E2E source covers eight UI starters plus API/backend smoke, i.e. all ten actual starter directories. PR #30's 105 changed files contain no changes under `packages/create-quoravel*`, `starters/`, or `scripts/release-smoke.mjs`; therefore this evidence applies to the generator/starter source now on merged `main`.

**Scope of this evidence (important):** all 109 executable wrappers have passed packed-artifact scaffold smoke and basic generated-manifest/dependency checks. This does **not** mean each generated project has passed its own typecheck, build, unit/integration suite, runtime smoke, or full domain-feature audit. The release-smoke builds/tests the umbrella consumer app, not 109 independent consumer projects. Keep those quality gates pending per generator.

**Repeat-work prevention:** do not create a second all-109 scaffold loop that duplicates `scripts/release-smoke.mjs`. Extend that existing matrix only if a concrete missing assertion is identified (e.g. route/model/workflow/domain behavior), and preserve its clean packed-artifact execution model.


### Phase 1b package metadata audit — batch 1 (2026-12-26)

Reviewed source package manifests and entry points for the nine generators mapped to dedicated existing starters (admin, api, auth, backend, blog, ecommerce, frontend, saas, telwincss) plus create-quoravel-portfolio as a generic-preset control.

Verified findings:
- All nine dedicated-starter generator manifests use Node.js >=20, an executable bin/index.js, create-quoravel: workspace:*, beta publish configuration, and a prepack sequence invoking both prepare-package.mjs and sync-template.mjs.
- scripts/sync-template.mjs explicitly maps each of the nine dedicated starter directories to its matching generator package, copies the starter into the package template/, filters local runtime/data artifacts, and rewrites supported workspace dependency ranges in the copied manifest.
- scripts/prepare-package.mjs rewrites supported workspace:*, workspace:^, and workspace:~ dependency ranges in the package manifest to the current workspace version and rejects unsupported protocols. Source manifests intentionally differ from packed manifests.
- create-quoravel-portfolio is not a dedicated portfolio application: its entry point selects default-app and adds portfolio preset metadata. Its package manifest does not include a template/ file entry and its prepack does not run sync-template.mjs. It remains classification C and must not count toward the 30 new domain starter target.

Audit coverage is 10/109 source manifests reviewed; the remaining 99 are pending. This batch does not establish generated-project build/typecheck/test/domain quality for any generator. Do not classify the nine dedicated-starter wrappers as A until their generated application outputs pass the required quality gates.

Next: continue package metadata review in bounded batches, then reconcile README claims and packed manifests against actual generated output. Preserve the existing packed-artifact scaffold matrix; do not duplicate it.


### Phase 1b package metadata audit — batch 2 (2026-12-26)

Reviewed 18 additional generic preset manifests: accessibility, agriculture, ai, ai-agent, analytics, api-gateway, automation, bi, booking, browser-extension, chat, clinic, cloud-native, collaboration, community, computer-vision, course-platform, and crm.

All 18 manifests share this contract: Node.js >=20; one matching CLI bin; create-quoravel: workspace:* dependency; published files limited to bin, README.md, and CHANGELOG.md (no dedicated template directory); and prepack runs prepare-package.mjs only. Representative entrypoints for accessibility, ai-agent, and booking all select default-app, set templatePackage to create-quoravel, and write descriptive preset metadata. The README describes intended features, but the scaffold path remains the generic default-app; do not treat those descriptions as proof of domain workflows or implementation.

Metadata audit coverage is now **28/109** source manifests (nine dedicated-starter wrappers, portfolio as a generic control, and 18 additional generic wrappers); **81 remain pending**. The 18 reviewed wrappers remain preliminary C. No generated-project build/typecheck/test/domain quality gate is satisfied by this source audit.

Next: review the remaining 81 package manifests/entrypoints, reconcile README feature claims with generated files, and preserve the existing all-109 packed scaffold matrix rather than duplicating it.


### Phase 1b package metadata audit — batch 3 (2026-12-26)

Reviewed 24 additional generic preset manifests: cron, dashboard-analytics, data-pipeline, data-visualization, data-warehouse, deployment, desktop, directory, distributed, document-ai, documentation, edge, elearning, embedded, erp, etl, event-driven, examination, feedback, file-processing, flashcards, forum, headless, and healthcare.

All 24 package manifests use Node.js >=20, a matching CLI executable, create-quoravel: workspace:* dependency, published files limited to bin/README/CHANGELOG (no dedicated template), and a prepack script that runs prepare-package.mjs only. Representative entrypoints (cron, ERP, desktop, forum, healthcare) all select default-app with templatePackage create-quoravel and add preset metadata only.

A significant documentation gap is now evidenced: representative README files describe concrete domain features such as scheduled-job history, ERP finance/purchasing/sales modules, forum moderation, patient records/appointments/diagnoses, and native desktop integration, but their generator entrypoints still scaffold the generic default-app. Until real domain behavior exists, these README feature lists must be treated as intended preset descriptions, not implemented features; these generators remain preliminary C and must not count toward the 30 new domain starter target.

Source metadata audit coverage is now **52/109** (28 previously reviewed + 24 in this batch); **57 remain pending**. No app-level build/typecheck/test/domain validation is implied by this metadata review.

Next: review the remaining 57 manifests and entrypoints, reconcile README claims, and validate actual generated outputs without duplicating the existing packed-artifact smoke matrix.


### Phase 1b package metadata audit — batch 4 (2026-12-26)

Reviewed 30 additional generic preset manifests: helpdesk, hospital, hotel, hrm, integration-hub, inventory, invoicing, iot, kiosk, knowledge-base, landing, llm, lms, logistics, marketplace, media-processing, membership, message-broker, messaging, ml, modular, monolith, multilingual, multitenant, news-portal, performance, plugin-platform, polling, pos, and project-management.

All 30 manifests use Node.js >=20, a matching CLI bin, create-quoravel: workspace:* dependency, published files limited to bin/README/CHANGELOG, no dedicated template, and a prepack script that runs prepare-package.mjs only. Representative entrypoints for helpdesk, hospital, hotel, HRM, IoT, and LLM all select default-app and create-quoravel as the template source, then write preset metadata only. Their READMEs describe ticketing, inpatient management, room reservations, employee attendance/payroll, device telemetry/commands, and LLM provider/prompt/streaming features; these behaviors are not supplied by the generator entrypoints.

These are therefore preliminary C metadata presets, not domain-complete starters. README feature descriptions must be reconciled before these packages can be marketed as implemented domain solutions or counted toward the 30-new-starter goal.

Source metadata audit coverage is now **82/109** (52 previous + 30 in this batch); **27 remain pending**. No app-level build/typecheck/test/domain validation is implied.

Next: finish the remaining 27 source manifest/entrypoint reviews, then reconcile all README claims and define a shared truthful preset capability/status contract before implementation changes.


### Phase 1b package metadata audit — batch 5 (2026-12-26)

Reviewed the final 27 generic preset package manifests: pwa, quiz, rag, real-estate, recommendation, reporting, research, restaurant, school, search-engine, serverless, support-center, survey, task-management, testing-platform, translation, transportation, travel, tutoring, university, vector-search, video-conference, voice, webhook, whiteboard, worker, and workflow.

All 27 manifests use Node.js >=20, a matching CLI bin, create-quoravel: workspace:* dependency, published files limited to bin/README/CHANGELOG, no dedicated template, and prepare-package-only prepack. Representative entrypoints for PWA, restaurant, real-estate, school, vector-search, video-conference, and workflow all select default-app and write preset metadata only. Their README descriptions of service workers/offline support, restaurant operations, property transactions, school administration, vector indexing, video conferencing, and workflow execution are not evidence that those domain workflows are scaffolded.

**Source `package.json` metadata review is now complete for all 109/109 generators.** This is a narrow completion milestone only; it does not complete Phase 1b. Nine wrappers use dedicated existing starters; the remaining 100 are generic default-app preset wrappers. Entry-point/README reconciliation beyond representative samples, dependency/runtime compatibility, packed artifact metadata review beyond the existing release-smoke assertions, and per-generated-project build/typecheck/unit/integration/domain validation remain open.

Next: finish README and entrypoint claim reconciliation across all 109, audit dependency/runtime compatibility, then establish independent generated-project quality gates. Do not create duplicate all-109 scaffold smoke coverage.


### Phase 1b README claim-to-entrypoint reconciliation — complete (2026-12-26)

Reviewed the opening descriptive paragraph in each of the **109 generator READMEs** and compared it with the corresponding executable `bin/index.js` starter selection and preset behavior.

Verified results:
- **100/109** wrappers select `default-app` and write preset metadata. Their README opening descriptions advertise a named domain, platform, or capability (examples include agriculture, browser extensions, clinic, CRM, ERP, hospital, hotel, inventory, restaurant, real estate, school, vector search, and workflow), but the executable does not generate those domain workflows.
- **9/109** wrappers select existing dedicated starters: `admin-app`, `api-app`, `auth-app`, `backend-app`, `blog-app`, `ecommerce-app`, `frontend-app`, `saas-app`, and `telwincss-app`. Their broad README descriptions match the selected starter categories, but these generators remain unclassified until generated applications pass their own quality gates.
- This audit covers each README's opening descriptive paragraph and its corresponding entrypoint. It is not a line-by-line audit of every README section, nor does it establish generated-app domain completeness.

**Disposition:** Keep the 100 generic wrappers at preliminary classification C. Treat their README capability lists as intended preset scope, not as implemented generated functionality. Do not count them toward the 30 new domain-starter target. Keep the nine dedicated-starter wrappers unclassified pending typecheck, build, unit/integration tests, runtime smoke, and domain-specific assertions.

### Phase 1b dependency/runtime compatibility review — partial (2026-12-26)

Source manifests for all 109 generators were reviewed in the preceding batches. Additional inspection of root CI and compatibility scripts establishes:
- Root CI quality jobs cover Ubuntu Node 20 and 22 plus Windows Node 22. The Node 20 job runs workspace build and `check:module-compat`.
- Package-integrity and packed release-smoke jobs currently run on Node 22.
- `scripts/audit-module-compatibility.mjs` inventories 135 public `@quoravel/*` runtime packages; it does not directly include the unscoped `create-quoravel-*` generator CLI packages in that runtime entrypoint audit.
- `scripts/release-smoke.mjs` packs and executes all 109 generator binaries and validates generated package manifests/preset status, but the CI job runs on Node 22 and does not install/build/test 109 independent generated applications.
- `prepare-package.mjs` handles supported workspace protocols in dependencies, devDependencies, optionalDependencies, and peerDependencies. Dedicated starter template synchronization separately rewrites dependency ranges in copied starter manifests.

Remaining work:
- Run the packed 109-generator smoke on Node 20 as well as Node 22, and verify Windows generator execution before claiming full platform compatibility.
- Validate external, peer, and optional dependency installation in generated projects.
- Add per-generated-app build/typecheck/tests/domain assertions by template family, without duplicating the existing scaffold matrix.

**Phase 1 status remains partial.** README opening-description reconciliation is complete for 109/109. Source package manifest review is complete for 109/109. Dependency/runtime compatibility is only partially reviewed; generated-app quality and domain behavior remain pending.


### Phase 1b existing starter quality coverage reconciliation — source coverage verified (2026-12-26)

Mapped workspace configuration, TypeScript inclusion, E2E tests, and the completed CI run to all ten actual starter directories.

Verified coverage:
- `pnpm-workspace.yaml` includes both `packages/*` and `starters/*`. Therefore the recursive root `pnpm build` builds all workspace starter projects; the PR #31 CI Build job completed successfully.
- Root `tsconfig.json` includes `starters/*/**/*.ts`. The CI typecheck passed on Ubuntu Node 20, Ubuntu Node 22, and Windows Node 22.
- `e2e/starters.spec.ts` covers eight UI starters: admin, auth, blog, default, ecommerce, frontend, SaaS, and Tailwind CSS. It checks each declared route, responsive viewports, keyboard focus, and axe serious/critical violations.
- The same E2E suite separately starts `api-app` and `backend-app` and checks health and posts read endpoints.
- CI run **51897506543** for PR #31 head `9cfe9a4a5f9336673aa3412a1f2b7a965fa724e7` completed successfully across all jobs: Node 20/22 Ubuntu, Node 22 Windows, package integrity, E2E, build, PostgreSQL integration, coverage, and the packed 109-generator release smoke. Staging smoke run **51897506472** also completed successfully.

**Important boundary:** these checks validate the ten source starter workspace projects. They do not independently install/build/typecheck each application copied from the nine dedicated generator packages' packed `template/` archives. The existing release-smoke executes all 109 packed generator CLIs and validates generated manifests/status metadata, but only installs/builds/migrates/boots the umbrella consumer app.

**Decision:** source starter build/typecheck/runtime coverage is verified. Keep the nine dedicated-starter generator wrappers unclassified until their packed generated outputs pass isolated installation/build/typecheck and relevant domain assertions. Do not duplicate the existing source starter E2E matrix or all-109 scaffold loop.

**Next implementation target:** extend the existing packed release-smoke incrementally for the nine dedicated starter-backed outputs. Group by actual template/dependency families, include peer/optional dependency handling (especially optional Tailwind CSS peer behavior), and assert routes/workflows already promised by each source starter. Keep the 100 metadata-only generic presets out of domain-starter quality claims.



### Phase 1b packed dedicated-template archive parity gate — implemented, awaiting CI (2026-12-26)

A separate `scripts/starter-template-parity-smoke.mjs` is invoked by the existing CI release-smoke job after the established all-109 generator smoke. It packs the nine dedicated-starter generator packages using their real `prepack` hooks, extracts each resulting npm archive, and recursively compares every copied regular file under the archive's `package/template/` with its corresponding `starters/<name>/` source file. A missing or byte-different file fails the gate. The check excludes `package.json` (rewritten by the pack/scaffold process) and the known scaffold-ignored runtime artifacts (`node_modules`, `dist`, `.quoravel`, `.env`, `database.sqlite`).

This avoids editing `scripts/release-smoke.mjs`, which is also changed by PR #28, and keeps PR #31 file isolation intact. The existing all-109 scaffold matrix remains unchanged. This is a packed archive integrity gate only—not generated-app dependency installation, build/typecheck, peer/optional dependency validation, or domain-workflow verification. The nine dedicated generators remain unclassified until those further gates pass.


### Phase 1b standalone generated-project CLI script correction (2026-12-26)

A focused review of the nine dedicated starter manifests found that their `dev`, `build`, and (where present) migration scripts invoked `node ../../packages/cli/dist/bin.js`. That relative path is valid only inside the Quoravel monorepo and breaks after a generator copies the starter into an independent project. The shared scaffold rewrites dependency versions and the project name, but does not rewrite these script paths.

Corrected the nine dedicated starter manifests to invoke the installed `quora` executable supplied by their existing `@quoravel/cli` devDependency. The packed-template parity smoke now explicitly checks the packed template's standalone `dev`/`build` and applicable migration commands before accepting the archive. This reuses the existing CLI dependency and does not add a new package or duplicate generator loop.

Evidence and boundary:
- Source manifests for admin, api, auth, backend, blog, ecommerce, frontend, saas, and telwincss all declared the monorepo-relative CLI path.
- `packages/create-quoravel/lib/scaffold.js` copies the template and rewrites package name/workspace dependency ranges; it does not rewrite scripts.
- The correction is limited to the nine existing dedicated starter manifests and the PR #31 parity smoke.
- The parity assertion verifies script contract in packed templates. It does not yet prove isolated npm dependency installation, build/typecheck, runtime/domain workflows, or optional Tailwind peer behavior. Keep all nine generator classifications unfinalized until those gates pass.


### Phase 1b dedicated generated-project install/typecheck/build gate (2026-12-26)

The previous PR #31 head passed CI and staging (CI run 51911725492; staging run 51911725558). The baseline now includes PR #28 merged into `main` at `5c1318d38a5823438caf07e24683a3973c407dd1`. PR #31 deliberately leaves PR #28's `scripts/release-smoke.mjs` untouched and adds a separate generated-project gate in its own workflow.

A package-boundary audit found a standalone typecheck dependency gap:
- All nine dedicated starters' `tsconfig.json` files explicitly request Node ambient types through `types: ["node"]`.
- Their package manifests did not declare `@types/node`; the root workspace manifest does declare it as a root devDependency, which can mask the omission while typechecking source starters inside the monorepo.
- The first implementation added `@types/node` directly to the nine starter manifests, but CI run 51915144412 exposed a frozen-lockfile mismatch. Because `pnpm-lock.yaml` is owned by merged PR #28, that approach was superseded without changing the lockfile. The corrected implementation injects `@types/node@^22.10.2` in the shared scaffold only when a copied `tsconfig.json` explicitly requests Node ambient types; source starter manifests remain unchanged.

Added `scripts/dedicated-starter-generated-project-smoke.mjs`. It discovers each starter's transitive internal `@quoravel/*` dependency closure from package manifests, packs those local packages plus `create-quoravel` and the nine dedicated generator artifacts, executes each packed generator into a clean temporary directory, installs external dependencies while resolving Quoravel packages from local release tarballs, runs TypeScript `--noEmit`, runs the generated `quora build` script, and runs `quora migrate` where the starter exposes it. The Tailwind starter's optional peer declaration is checked without promoting it to a required dependency.

The new gate is called from the PR #31-owned `.github/workflows/ci.yml` after the existing archive parity check. It does not edit or duplicate `scripts/release-smoke.mjs`, the all-109 scaffold matrix, or the source starter E2E suite.

**Status:** install/typecheck/build/migrate verification passed in CI run 51915472292 and staging run 51915472297. The nine dedicated generators remain unclassified until generated runtime/domain checks are complete. This gate validates isolated dependency installation, typecheck, build, and migration entrypoints; it does not yet prove complete HTTP/domain workflows or finalize the 100 generic preset dispositions.


## PR #28 merged baseline and PR #31 isolation (2026-12-26)
- PR #28 is merged into `main`; current main head is `5c1318d38a5823438caf07e24683a3973c407dd1`.
- PR #31's latest pre-extension head `5709ddf9e401dd45615117d804212b9fab9bd0ab` was tested against that main baseline by GitHub Actions. CI run [51911725492](https://github.com/saipul12c/quoravel/actions/runs/51911725492) passed all nine jobs; staging run [51911725558](https://github.com/saipul12c/quoravel/actions/runs/51911725558) passed.
- PR #31 has zero changed-file overlap with merged PR #28's 61 files. PR #31 deliberately leaves `scripts/release-smoke.mjs`, `packages/ai-core`, and PR #28-owned starter files untouched.
- The new generated-project gate is isolated in `scripts/dedicated-starter-generated-project-smoke.mjs` and the PR #31-owned CI workflow.


### Correction: generated Node types without touching the merged lockfile (2026-12-26)

The first attempt to declare `@types/node` directly in the nine starter manifests caused `pnpm install --frozen-lockfile` to reject the workspace because `pnpm-lock.yaml` did not contain the new specifiers. This was confirmed in CI run [51915144412](https://github.com/saipul12c/quoravel/actions/runs/51915144412) and staging run [51915144414](https://github.com/saipul12c/quoravel/actions/runs/51915144414); the jobs stopped at workspace installation before the generated-project smoke executed.

Because `pnpm-lock.yaml` is part of merged PR #28, PR #31 does not modify it. The direct manifest additions have been reverted. Instead, shared `packages/create-quoravel/lib/scaffold.js` now detects a generated `tsconfig.json` that explicitly requests Node ambient types and adds `@types/node@^22.10.2` to the generated app's devDependencies. This applies consistently to all generator outputs that use such a TypeScript configuration, including generic presets based on the shared default starter. A focused scaffold unit test covers both the injection case and the no-injection case.

The isolated generated-project smoke continues to assert the dependency is present in the generated output, then performs local-artifact install, typecheck, build, and applicable migrations. **The corrected implementation awaits a fresh CI/staging run.** The merged lockfile and PR #28-owned files remain unchanged.


### Generated-project runtime and route smoke (2026-12-26)

The isolated install/typecheck/build/migration gate is verified:
- CI run [51915472292](https://github.com/saipul12c/quoravel/actions/runs/51915472292) passed all nine jobs.
- Staging run [51915472297](https://github.com/saipul12c/quoravel/actions/runs/51915472297) passed.
- The release-smoke job confirmed all nine packed dedicated generator outputs could install dependencies, typecheck, build, and run migrations where declared.
- The shared scaffold Node-types correction and its positive/negative unit tests passed. The lockfile remained unchanged.

The next extension to the same dedicated generated-project smoke boots each generated `dist/server/server.js` process with an isolated SQLite database, waits for the appropriate health endpoint, and requests the UI route matrix already exercised by the source starter E2E suite. API and backend outputs additionally request `GET /api/posts`. Missing routes and server errors fail the gate; expected redirects/auth responses remain acceptable for protected routes. The server is terminated and the temporary project removed after each check.

**Status:** runtime-route smoke implementation added; fresh CI/staging verification pending. This remains a route-availability smoke, not a replacement for browser-based authenticated domain workflows. The nine dedicated generators remain unclassified pending the broader domain/runtime evidence.


### Phase 1b dedicated generated-project runtime and route smoke — CI verified (2026-12-26)

The generated-project smoke now completes the full current gate for all nine dedicated generator outputs:
- Each packed generator creates a clean standalone project.
- Dependencies install using local Quoravel release tarballs and external npm dependencies.
- TypeScript `tsc --noEmit`, production `quora build`, and applicable `quora migrate` commands pass.
- Each generated production server boots with an isolated SQLite database and responds successfully on its expected health endpoint.
- The smoke requests the established UI route matrix for admin, auth, blog, ecommerce, frontend, SaaS, and TelwinCSS; API and backend additionally return HTTP 200 from `GET /api/posts`.
- Temporary server processes and generated directories are cleaned up after each check.

**Verification:** PR #31 head `8fcadbd8ba1909feec6d6af7cde146d4b5949d87`; [CI run 51916439942](https://github.com/saipul12c/quoravel/actions/runs/51916439942) passed all nine jobs and [staging run 51916439971](https://github.com/saipul12c/quoravel/actions/runs/51916439971) passed. The CI release-smoke job includes both packed-template parity and this generated-project gate.

**Boundary:** this verifies generated install/build/migration/runtime route availability. It does not yet verify authenticated create/update/delete operations, persistence across requests/restarts, full domain workflows, or every README feature claim. The nine dedicated generators therefore remain unclassified pending domain and security review; the 100 generic metadata presets remain preliminary C and are not domain-complete starters.

**Next phase:** add narrowly scoped authenticated workflow assertions using the existing starter test fixtures and routes, including database persistence and cleanup. Avoid duplicating the source browser E2E matrix or changing PR #28-owned `scripts/release-smoke.mjs` / `pnpm-lock.yaml`.


### Phase 1b authenticated API/backend domain smoke — implemented; later CI verification pending on expanded head (2026-12-26)

A source audit of the nine dedicated starters found real write-capable behavior in multiple domains, but the generated-project smoke only checked server startup, health endpoints, and route availability. The next gate is being added incrementally rather than trying to automate every browser/session flow in one large change.

The first bounded slice covers the two API-oriented generated projects:
- `api-app`: assert unauthenticated writes are rejected; use the development/test-only seeded bearer token to create a post; read it back; update title/body/published state; delete it; and assert it is no longer found.
- `backend-app`: run with a dedicated smoke-only `API_WRITE_TOKEN`; assert unauthenticated writes are rejected; create a post with the bearer token; read it back; delete it; and assert a 404 afterward.
- The generated server continues to use its isolated SQLite database. The smoke token is injected only into the temporary test process environment and is not written into generated project files.

This is an authenticated write/persistence gate for the API and backend starter outputs, not proof of all domain workflows or production readiness. Admin user management, auth registration/profile/password flows, blog post ownership/CRUD, e-commerce checkout/order/stocks, and SaaS team/membership/plan permissions still need dedicated generated-project workflow assertions. Frontend-only starters have no backend write workflow to assert.

**Status:** implementation added to `scripts/dedicated-starter-generated-project-smoke.mjs`; fresh CI/staging verification is pending. Keep all nine dedicated generator classifications unfinalized until their relevant domain/security checks are complete.


### Phase 1b generated admin/auth session workflow smoke — implemented; later CI verification pending on expanded head (2026-12-26)

Source review confirmed that admin and authentication starters use session-backed routes protected by CSRF and role middleware. Existing source E2E checks route availability/accessibility but does not prove these workflows against each packed generated output.

The existing `scripts/dedicated-starter-generated-project-smoke.mjs` now verifies:
- `admin-app`: CSRF-backed login with the development-only seeded admin account, create a user, confirm database-backed read-after-write, delete it and confirm removal, then verify a logged-in member cannot access the admin user page.
- `auth-app`: register a user, verify authenticated session and persisted account, update profile, change password, logout, verify protected-route denial, and relogin with the new password.

The smoke uses isolated cookie jars, reads CSRF tokens from rendered forms, and submits URL-encoded forms through real generated HTTP routes. Data stays in temporary generated-project SQLite databases; no repository secrets or generated source files are changed.

**Status:** implemented; fresh CI/staging verification pending. Blog ownership/CRUD, e-commerce checkout/inventory, and SaaS team/owner authorization remain pending. Keep all nine dedicated generator classifications unfinalized until relevant domain/security gates are complete.


### Phase 1b generated blog/e-commerce/SaaS domain workflow gate — implemented, awaiting CI (2026-12-26)

Source-route and migration review identified the actual generated workflows and seeded fixtures. The existing packed generated-project smoke now exercises the following over real HTTP sessions against isolated SQLite databases:

- **blog-app:** added two development-only member author fixtures alongside the existing admin fixture. One author creates, updates, and deletes a post; a second author is denied the edit page and cross-owner update/delete attempts. The original post is checked after the denied requests to prove it was not modified or removed.
- **ecommerce-app:** two independent authenticated buyer sessions each add 20 units of the seeded product to their carts while only 25 units exist. Their checkout requests run concurrently. Exactly one checkout must commit; the other must return to its cart. The generated order and 20-unit order item are verified, stock must be exactly five, and the failed cart must remain intact.
- **saas-app:** the owner creates a team and receives owner membership; a non-member is denied access to that private team; a member cannot change the seeded team's plan; and the owner can change the plan with read-after-write verification.

The test reuses the existing CSRF/session helpers and generated-project runner; it does not add a second scaffold/install/build matrix. Blog author fixtures are development-only migration seed data and are excluded in production, like the existing demo account.

**Status:** implementation added; fresh CI/staging verification pending. The prior API/backend and admin/auth workflow checks remain in the same generated-project gate and are now covered by the latest known passing CI/staging baseline, but the new combined head must pass again before these records are marked verified.

**Boundary:** passing these assertions will verify the tested starter workflows, not every README claim, every production security scenario, all 109 generator application builds, or the full 30-starter roadmap. Keep the nine dedicated generator classifications unfinalized until the remaining compatibility and evidence review is complete.


**Verification update:** commit `b5b436ff15b3b6efb126846606727e9a6104c242` passed CI run `51926031554` (9/9 jobs) and staging run `51926031570` (1/1 job). This verifies the API/backend and admin/auth workflows present on that commit. The expanded blog/e-commerce/SaaS gate above is a new change and remains unverified until fresh runs complete.


### Phase 1b SaaS generated-project smoke diagnostic — test correction awaiting CI (2026-12-26)

The expanded head `72047e05e0ef9bf5fe358c8a12bcd39b3ce44349` passed generated admin/auth, blog ownership/CRUD, and e-commerce concurrent checkout/order/stock assertions, then failed at the SaaS non-member team access assertion. Staging completed successfully, but CI did not.

Source review confirms `requireTeamMember` checks the exact `team_members(team_id, user_id)` pair and redirects unaffiliated GET requests to `/dashboard`. The smoke test's team ID extraction searched forward from the visible team label rather than matching the anchor that contains that label, and its redirect assertion compared the raw Location header.

The test is corrected to resolve the ID from the exact dashboard anchor label and normalize Location through URL pathname. Diagnostic output now includes the rendered team links or actual status/location. This is a test precision correction, not a change to SaaS application authorization. **Fresh CI/staging verification remains mandatory.**


### Phase 1b generated dedicated-project domain workflows — CI and staging verified (2026-12-26)

Commit `d1b26d0507c103c35676768bfc18467fcc39e069` passed [CI run 51929244249](https://github.com/saipul12c/quoravel/actions/runs/51929244249) with all nine jobs and [production-mode staging run 51929244254](https://github.com/saipul12c/quoravel/actions/runs/51929244254) with its job successful.

The clean-install/release-smoke job confirms all nine dedicated packed generator outputs independently install, typecheck, build, run applicable migrations, boot, and serve expected health/routes. Real HTTP/session workflow assertions also passed:
- **admin-app:** seeded admin login, CSRF-protected user creation, persisted read-after-write, deletion, and member denial of admin-only access.
- **api-app:** unauthenticated write rejection and authenticated create/read/update/delete with persistence checks.
- **auth-app:** registration, session, profile/password update, logout, protected-route denial, and relogin.
- **backend-app:** unauthenticated write rejection and authenticated create/read/delete with persistence checks.
- **blog-app:** author create/update/delete and cross-author edit/update/delete denial; original content remains intact after denied attempts.
- **ecommerce-app:** concurrent checkouts against finite stock; exactly one order commits, stock is atomically reduced, and failed cart remains intact.
- **saas-app:** owner membership creation, non-member private-team denial, member plan-change denial, and owner plan update with read-after-write.
- **frontend-app** and **telwincss-app:** standalone install/typecheck/build/runtime route checks; no backend write workflow is claimed for these frontend-only starters.

The SaaS failure on commit `72047e0` was isolated to test-side team-link ID extraction/redirect normalization. The corrected exact-anchor matching and normalized pathname assertion passed on `d1b26d0`; no SaaS authorization source change was made for this correction.

**Boundary:** These checks verify the listed generated-project workflows, not every README claim, every production threat scenario, or final A/B dispositions. Keep the nine dedicated generator classifications unfinalized pending compatibility and security review. The 100 generic default-app metadata presets remain preliminary C and are not counted as domain starters. Phase 1b is not complete for all 109 generators; Node 20/Windows packed-generator execution and broader per-generator compatibility/disposition work remain open. PR remains Draft; no merge or publish.


### Packed generator runtime compatibility matrix — added, awaiting CI (2026-12-26)

The existing all-109 packed generator release smoke previously ran only in the Node 22 Ubuntu release-smoke job. Added a dedicated CI matrix that executes the same `pnpm test:release-smoke` against:
- Ubuntu + Node 20, to verify the published generator CLIs at the declared minimum Node major.
- Windows + Node 22, to verify packed generator execution and generated manifest/preset checks on the supported Windows CI platform.

The job performs frozen workspace installation and build before packing and executing all 109 published generator CLIs. It deliberately reuses the existing release-smoke implementation instead of introducing another generator loop. The full generated dedicated-project HTTP/domain workflow gate remains in the existing Ubuntu Node 22 release-smoke job; this matrix is specifically the all-109 CLI compatibility check.

**Status:** CI matrix added; results pending. Node 20 Windows is not claimed by this matrix. Final generator dispositions remain open until compatibility evidence is reviewed.


### Windows packed-generator smoke failure — root cause and correction (2026-12-26)

The first compatibility-matrix run exposed a real cross-platform path bug in `scripts/prepare-package.mjs`, not a generator package failure. On Windows, `process.cwd()` produced a path whose relative suffix used backslashes (for example `packages\\contracts`), while the guard checked only the POSIX prefix `packages/`. Consequently the first `pnpm pack` prepack hook rejected a valid workspace package directory before any of the 109 generator archives were packed.

**Correction:** derive the package path with Node's `path.relative(root, packageDirectory)`, then normalize platform separators using `split(sep).join('/')` before applying the existing `packages/` boundary check. This retains the guard against running the script outside a package directory while supporting both Windows and POSIX paths. No generator implementation or package metadata was changed.

**Verification status:** the Ubuntu Node 20 packed all-109 generator smoke passed on the failing commit; the Windows Node 22 job failed at the first package prepack hook due to this path check. The path correction is committed and awaiting the Windows + Node 22 and Ubuntu + Node 20 matrix rerun. Do not mark Windows compatibility complete until the rerun passes.


### Windows packed-generator install command-length correction (2026-12-26)

The path-separator correction allowed Windows to pack all artifacts and reach the clean installer, where the next failure was `The command line is too long.` The release smoke passed more than 100 absolute tarball paths as positional arguments to one `npm install` process; Windows command-line limits rejected that invocation before dependency installation. This is a test-harness portability issue, not a generator or package failure.

**Correction:** use the PR #31-isolated runner and write the local tarball dependency map into the temporary `scaffolder-tools/package.json` using relative `file:../tarballs/<archive>.tgz` specifications, then invoke `npm install` without the long positional argument list. The temporary workspace remains isolated and is removed by the existing `finally` cleanup. This preserves installation of every packed local artifact while avoiding Windows command-line length limits.

**Verification:** CI run `51936541637` confirmed Ubuntu Node 20 packed-generator smoke passed and the Windows path guard/build/install setup passed, then failed specifically at the oversized npm install command. The new manifest-based install correction is awaiting a fresh matrix run. Do not mark Windows compatibility complete until that run passes.


### Packed generator runner: complete internal dependency closure (2026-12-26)

Both Ubuntu Node 20 and Windows Node 22 packed-runner jobs reached temporary tools installation but failed with E404 for `@quoravel/ai-core@0.2.0-beta.3`. The isolated manifest omitted publishable runtime packages outside the original ten-package scaffold subset.

**Correction:** the runner discovers and packs every publishable `@quoravel/*` runtime package plus all 109 project generators, so internal dependencies resolve from local tarballs. The first implementation incorrectly hard-coded 128, a stale historical Phase 0 count. The current repository baseline and `scripts/audit-module-compatibility.mjs` both establish **135** public runtime packages. The runner assertion and this audit record are corrected to 135.

**Verification:** CI run `51951570443` — all standard jobs succeeded, staging run `51951570436` succeeded, but both packed-generator matrix jobs failed before npm installation because the stale assertion expected 128 while discovering 135. Re-run both matrix entries after this correction. Do not claim packed generator compatibility complete until both platforms pass.


### Packed generator runner: Node 20-compatible module entrypoint probe (2026-12-26)

After correcting the current runtime package inventory to 135, CI run [51954431136](https://github.com/saipul12c/quoravel/actions/runs/51954431136) reached the new consumer probe on both Ubuntu Node 20 and Windows Node 22. The probe then failed because it called CommonJS `require()` for every ESM public entrypoint. Many Quoravel packages intentionally publish only an `import` condition; Node 20 cannot synchronously require those ESM-only exports. This was a test assumption, not evidence that their ESM exports were broken.

**Correction:** keep ESM `import()` coverage for every discovered public runtime entrypoint, but run CommonJS `require()` only for export paths that explicitly declare a `require` or `module-sync` condition. This matches the repository's existing module compatibility audit contract and supports Node 20 without weakening checks for packages that promise synchronous require compatibility.

**Verification:** staging run [51954431127](https://github.com/saipul12c/quoravel/actions/runs/51954431127) passed; standard CI jobs passed, while both packed-generator jobs failed at the overly broad require probe. Fresh matrix verification is pending.


### Packed generator runner: include unscoped scaffolding foundation (2026-12-26)

The 135-runtime-package closure and module-entrypoint probes now pass on both Ubuntu Node 20 and Windows Node 22. The next stage exposed a missing artifact in the isolated consumer install: every `create-quoravel-*` generator imports `create-quoravel/scaffold`, but the umbrella scaffolder package is named `create-quoravel` (unscoped), so the runner's `@quoravel/*` discovery did not include it. The first generator therefore failed with `ERR_MODULE_NOT_FOUND: create-quoravel/scaffold` on both operating systems.

**Correction:** explicitly pack and install `packages/create-quoravel` alongside all 135 discovered public `@quoravel/*` runtime packages and all 109 generator artifacts. Keep the 135 inventory assertion scoped to the `@quoravel/*` namespace; do not miscount the separate unscoped scaffolding foundation. This is a real runtime dependency of every generator, not a test-only stub.

**Verification:** CI run [51957108460](https://github.com/saipul12c/quoravel/actions/runs/51957108460) confirms all standard CI jobs and E2E passed; staging run [51957108435](https://github.com/saipul12c/quoravel/actions/runs/51957108435) passed. Both packed-generator matrix jobs passed artifact packing, local installation, and 136 public ESM entrypoint imports/10 supported CommonJS loads, then failed when the first generator executed because `create-quoravel` was absent. Fresh matrix verification is pending.


### Packed generator runner: include the separate CLI installer artifact (2026-12-26)

The latest Ubuntu Node 20 and Windows Node 22 matrix reached the final installer smoke after successfully installing the 135 public runtime packages, importing all 136 public ESM entrypoints, loading the 10 explicitly synchronous CommonJS entrypoints, and scaffolding all 109 generators. Both platforms then failed at the separate create-quoravel-cli installer invocation: the runner executed node_modules/.bin/create-quoravel-cli, but the package itself had not been included in the local tarball install. It is deliberately excluded from the 109 create-quoravel-* project-generator loop, and the prior dependency closure included only create-quoravel plus @quoravel/* runtime packages.

**Root cause:** the smoke runner tested the installer executable without packing/installing its owning package. Linux reported ENOENT; Windows reported the missing command/batch executable. These are the same missing-artifact defect, not separate platform-specific source defects.

**Correction:** add packages/create-quoravel-cli explicitly to the local package artifact set, retain its exclusion from the 109 project-generator inventory, and assert that its tarball is present before executing the installer smoke. Keep the 135 runtime inventory scoped to @quoravel/*; the two unscoped packages (create-quoravel and create-quoravel-cli) are separate required artifacts.

**Verification:** CI run [51962931160](https://github.com/saipul12c/quoravel/actions/runs/51962931160) passed all standard CI jobs and staging smoke checks; the Ubuntu Node 20 and Windows Node 22 packed-generator jobs failed only at this missing installer executable. Fresh matrix verification is required after this correction. PR #31 remains Draft and unmerged.


## Packed generator compatibility matrix — verified (2026-12-27)
- Commit `bfd1d52b2c4a7227a89676b175320d82ee4f0e7b` passed [CI run 51964713415](https://github.com/saipul12c/quoravel/actions/runs/51964713415): **11/11 jobs passed**, including packed generator CLI smoke on Ubuntu Node 20 and Windows Node 22. Production-mode staging smoke [51964713433](https://github.com/saipul12c/quoravel/actions/runs/51964713433) also passed.
- Both packed matrix jobs installed the isolated local artifact closure, exercised all 136 ESM entrypoints and 10 explicitly synchronous CommonJS entrypoints, executed all 109 project generator CLIs, and exercised the separate `create-quoravel-cli` installer. Inventory remains 135 `@quoravel/*` runtime packages plus two unscoped support artifacts; generator count remains 109.
- This closes the packed CLI compatibility gate only for Ubuntu Node 20 and Windows Node 22. It does not complete all 109 generated-app quality or final disposition audits.

## Phase 1b security review — blog draft visibility defect found and corrected (2026-12-27)
- Source review found `blog-app` allowed any authenticated user to read an unpublished post; the route checked login state but did not enforce author/admin ownership.
- Corrected draft visibility: unpublished posts now return 404 unless the visitor is the post author or an administrator. Published posts remain public.
- Extended the existing generated-project workflow smoke: create a draft, assert anonymous and authenticated non-owner requests both receive 404, assert the owner can read the draft, then continue existing cross-owner edit/update/delete denial and owner CRUD/persistence checks.
- This is an authorization correction, not a test-only assertion. Fresh CI/staging is required before calling it verified. Broader security review and final classification of all nine dedicated generators remain open.
- Initial middleware/config inspection: session-backed admin/auth/blog/ecommerce/SaaS starters register security headers, body limits, session and CSRF middleware; production configuration requires database sessions and secure cookies. API/backend use bearer-token protection for writes and security headers/body limits. Frontend/Tailwind presentation-only servers have a narrower middleware stack and remain in the broader hardening review.


## Phase 1b security review — reject fractional ecommerce quantities (2026-12-27)
- Review of `ecommerce-app` found the cart POST accepted any numeric quantity and clamped it to 1–10 without requiring an integer. A crafted value such as `1.5` was stored in the session, while `readCart()` intentionally ignores non-integer quantities. This produced a misleading cart count and a cart line that disappeared from cart/checkout calculations.
- The cart route now accepts only safe positive integers, keeps the existing maximum of 10 units per add request, and rejects fractional, non-finite, zero, and negative quantities without mutating the cart.
- The generated ecommerce workflow smoke now submits `1.5` and asserts the request is safely redirected and the cart remains empty before running the existing concurrent stock/checkout regression.
- This is a focused input-validation correction. Fresh CI/staging is pending; full nine-starter security review and 109-generator final disposition remain open.


## Phase 1b security review — scope blog admin listing by ownership (2026-12-27)
- Follow-up review of the blog draft-visibility correction found a second exposure path: `GET /admin` loaded every post for every authenticated user. Although draft detail pages now returned 404 to non-owners, another author could still see a draft title/status in the shared management listing.
- The listing now returns all posts only to administrators; non-admin authors receive only their own posts. Existing ownership checks on edit/update/delete remain in place.
- Extended the generated blog workflow smoke to assert a second author cannot see another author's draft in `/admin`, while an administrator can see it. This complements anonymous/non-owner draft detail denial and existing CRUD ownership checks.
- Fresh CI/staging verification is pending. This remains a focused authorization hardening change, not a full security signoff for all dedicated starters.


## Phase 1b security review — protect admin dashboard from member access (2026-12-27)
- Source review found the admin-app root dashboard checked only for an authenticated user. A regular member could therefore view administrator aggregate metrics and the latest user listing even though /admin/users itself correctly required the admin role.
- The root dashboard now redirects anonymous visitors to /login, returns HTTP 403 to authenticated non-admin users, and renders only for users with the admin role. Existing user-management routes retain their dedicated requireAdmin guard.
- Extended the generated admin-project workflow smoke: the seeded administrator must receive HTTP 200 and dashboard content; a seeded member can still authenticate but must receive HTTP 403 from / and the existing redirect denial from /admin/users.
- Status: implementation and regression added; fresh CI/staging verification pending. Continue the remaining dedicated-starter security audit; this focused correction is not a complete security signoff.


## Phase 1b security review — hide unpublished API posts (2026-12-27)
- Audit of the dedicated API starter found that unauthenticated public list and detail routes exposed records with published=0. The API supports creating/updating posts with a published flag, so a writer could intentionally save a draft that was still publicly readable.
- The public repository read methods now filter to published=1; pagination totals use the same filter so page metadata does not count hidden drafts. Drafts remain writable through the bearer-protected mutation endpoints but are not exposed by public read routes.
- Extended the generated API workflow smoke to unpublish a previously public post, assert its detail endpoint returns 404, and verify it is absent from the public collection while preserving authenticated update/delete checks.
- Status: implementation and regression added; fresh CI/staging verification pending. This is a focused API privacy correction, not a complete security signoff for every starter.


## API public draft visibility — smoke contract correction (2026-12-27)
- Fresh CI run [52025729341](https://github.com/saipul12c/quoravel/actions/runs/52025729341) found the new API draft-visibility regression assertion was reading the wrong JSON nesting level.
- The API controller wraps `paginate(...)` with `ok(...)`; the actual public response is `{ data: { data: Post[], meta: PaginationMeta } }`, not `{ data: Post[] }`. The test therefore called `.some()` on an object and failed before evaluating draft visibility.
- Corrected the generated-project smoke to read `publicData.data.data`, explicitly validate that it is an array, and then assert the unpublished post ID is absent. This preserves the API response contract and does not weaken the privacy assertion.
- CI run 52025729341: 10/11 jobs passed; only the clean-install/scaffold release smoke failed at this test assertion. Staging run 52025729348 passed. Fresh CI and staging rerun is required for the correction.
- The API repository filtering change from commit `4611c70bd306e52395f21a91464bfc0e6b1a4d74` remains unchanged.


## SaaS starter — atomic team creation (2026-12-27)
- Review menemukan pembuatan tim melakukan dua operasi database terpisah: insert `teams`, lalu insert membership owner. Jika operasi kedua gagal, tim yatim dapat tersimpan tanpa membership owner dan tidak terlihat/terkelola normal dari dashboard.
- Perbaikan: kedua insert sekarang dijalankan dalam satu `Connection.transaction`; kegagalan pada salah satu langkah membatalkan seluruh transaksi. Hasil insert tim juga divalidasi sebelum membership dibuat.
- Audit scope: ini memperbaiki konsistensi data, bukan klaim bahwa integrasi billing sudah production-ready. Gateway pembayaran tetap integrasi eksternal yang harus dikonfigurasi.
- Status: implementasi menunggu CI dan staging generated-project smoke. Regresi SaaS yang ada tetap menguji create team, owner membership, penolakan non-member, serta pembatasan perubahan paket untuk owner.


## SaaS starter — atomic team creation CI verification (2026-12-27)
- Commit `8e8fca767f4329c2a85d519634b91f0fbf153170` passed CI run [52043149320](https://github.com/saipul12c/quoravel/actions/runs/52043149320): **11/11 jobs passed**.
- Verified gates include build, Playwright + axe E2E, 82.65% coverage (80% minimum), clean install/scaffold release smoke, PostgreSQL 14 ORM integration, packed 109-generator CLI compatibility on Ubuntu Node 20 and Windows Node 22, package integrity, and lint/typecheck/tests on supported CI platforms.
- Production-mode staging run [52043149308](https://github.com/saipul12c/quoravel/actions/runs/52043149308) passed, including isolated production smoke, Docker Compose validation/build, and staging container health check.
- The SaaS team + owner-membership transaction fix is now CI/staging verified. This closes verification for this focused correction only; it is not a full security signoff or completion of Phase 1b.
- Remaining: continue the bounded security review and final dispositions for nine dedicated generators; 100 generic metadata presets remain preliminary C. The 30-new-starter target and later lifecycle/composition phases remain open. PR stays Draft and unmerged.


## Phase 1b security review — backend public draft visibility (2026-12-27)
- Audit lanjutan menemukan backend-app masih mengekspos record published = 0 melalui GET publik /api/posts dan /api/posts/:id. PostRepository.all() dan find() dipakai langsung oleh kedua endpoint tanpa filter publik.
- Perbaikan: kedua query repository kini hanya membaca published = 1; endpoint write tetap memerlukan bearer token dan operasi delete tetap memakai ID record secara langsung.
- Regression smoke pada generated packed project membuat post lewat bearer token, mengubah status record menjadi draft langsung di database SQLite test terisolasi (tanpa menambah endpoint publik), lalu memastikan detail mengembalikan 404 dan daftar publik tidak memuat ID draft. Setelah itu authenticated delete tetap diuji.
- Perubahan source, smoke, plan dan katalog digabung dalam satu commit. Status menunggu CI/staging; ini bukan full security signoff.


## Regression correction — backend generated smoke context (2026-12-27)
- CI run 52045714447 caught a test-harness defect, not a backend implementation failure: the backend draft regression invoked `run()` with `projectDir` and `runtimeEnv` from a scope where those variables did not exist.
- Corrected the runtime workflow boundary to pass the generated project directory and its isolated runtime environment into `verifyGeneratedDomainWorkflows()`. The backend workflow now updates only its generated SQLite database through those explicit parameters.
- The staging deployment smoke for commit bacf51c passed, but CI had 4 failing jobs due to the undefined test variables (lint on Ubuntu/Windows Node 20/22 and generated clean-install runtime smoke). Re-run all CI after this correction; do not mark backend draft regression CI-verified until green.


## Backend draft-visibility regression — CI/staging verified (2026-12-27)
- Commit `094fa684779192f47ca6ab4b0248f71c99975263` passed [CI run 52052748067](https://github.com/saipul12c/quoravel/actions/runs/52052748067): **11/11 jobs passed**. This includes Ubuntu Node 20/22 and Windows Node 22 lint/typecheck/tests, PostgreSQL 14, package integrity, 82.65% coverage (80% minimum), packed all-109 generator CLI compatibility on Ubuntu Node 20 and Windows Node 22, build, Playwright + axe, and clean-install/scaffold release smoke.
- Production-mode staging run [52052748031](https://github.com/saipul12c/quoravel/actions/runs/52052748031) passed.
- The backend public draft-visibility implementation and generated-project regression are now CI/staging verified. The preceding failed run was a test-harness context propagation defect; the generated project directory and isolated runtime environment are now explicitly passed to the workflow verifier.
- This closes only the backend public-read regression. It is not a full security signoff, does not complete Phase 1b, and does not complete the 30-new-starter target or lifecycle/composition phases. PR #31 remains Draft and unmerged.



## Phase 1b security review — require production administrator bootstrap (2026-12-27)
- Audit pada admin-app production migration menemukan konfigurasi bootstrap admin bersifat diam-diam opsional: ketika BOOTSTRAP_ADMIN_EMAIL dan BOOTSTRAP_ADMIN_PASSWORD sama-sama kosong, migrasi tetap sukses tetapi tidak membuat akun administrator. Karena starter tidak menyediakan registrasi publik atau jalur UI untuk membuat administrator pertama, instalasi dapat terlihat berhasil namun dashboard tidak dapat digunakan.
- Perbaikan: migrasi production sekarang wajib menerima email valid dan password minimal 12 karakter; migrasi berhenti dengan pesan konfigurasi yang jelas bila tidak terpenuhi. Seed akun demo development/test tetap tidak berubah.
- README dan .env.example menjelaskan kewajiban bootstrap ini.
- Regression pada generated-project smoke menjalankan migrasi production dua kali pada database SQLite terisolasi: tanpa kredensial harus gagal dengan pesan yang benar; dengan kredensial valid harus berhasil dan menghasilkan akun role admin dengan password hash (bukan plaintext).
- Status: implementasi + regression smoke ditambahkan; menunggu CI dan production-mode staging. Ini adalah hardening provisioning, bukan full security signoff. Phase 1b, 30 starter baru, dan lifecycle/composition phases tetap terbuka.


## Admin bootstrap smoke lint correction (2026-12-27)
- CI run 52064660628 completed with 8/11 jobs successful; the three lint/typecheck/test jobs (Ubuntu Node 20, Ubuntu Node 22, Windows Node 22) failed on the same ESLint finding: unused `signal` parameter in the generated-project smoke helper's child-process exit callback.
- The production-mode staging run 52064660693 passed. The other CI gates, including packed generator compatibility, PostgreSQL, Playwright + axe, package integrity, coverage (82.65%), build, and clean-install/scaffold smoke passed.
- Corrected the callback to accept only the used `code` argument. This is a lint-only test-harness correction; production bootstrap implementation and assertions are unchanged.
- Fresh full CI and staging verification are required. Do not mark the admin bootstrap finding CI-verified until those reruns pass. Phase 1b and the 30-starter/lifecycle targets remain incomplete.


## Follow-up correction: preserve signal only where referenced (2026-12-27)
- CI run 52066839170 exposed that the previous lint edit changed the wrong exit callback: `run()` still interpolates `signal` in its error message, while `runExpectFailure()` does not use its `signal` parameter.
- Corrected both signatures precisely: `run()` receives `(code, signal)`; `runExpectFailure()` receives only `code`. No lint suppression and no production behavior changes.
- CI run 52066839170: 8/11 jobs passed; the three platform lint jobs failed on these two ESLint findings. All other jobs passed, including packed generator smoke on Linux/Windows, build, PostgreSQL, E2E + axe, package integrity, clean install/scaffold smoke, and coverage 82.65%.
- Fresh full CI rerun is required. Production staging for the preceding admin bootstrap commit passed (run 52064660693), but it does not validate this follow-up test-harness correction.

- **Correction to the follow-up patch:** the callback edits are now applied by function scope to avoid replacing the first matching signature twice. Verified source signatures: `run()` uses `(code, signal)`; `runExpectFailure()` uses `(code)`. CI rerun remains pending.


## Phase 1b security review — prevent checkout error detail disclosure (2026-12-27)
- Audit pada `ecommerce-app` menemukan blok `catch` checkout menampilkan langsung `error.message` untuk semua kegagalan transaksi. Pesan dari driver database/SQL dapat berisi detail internal dan diteruskan ke halaman pengguna.
- Perbaikan: kegagalan bisnis stok yang diketahui memakai error bertipe `CheckoutRejectedError` dan tetap menampilkan pesan stok yang aman. Kegagalan lain menampilkan pesan generik; detail exception internal tidak dirender ke pengguna.
- Regression generated-project smoke tetap menjalankan dua checkout bersamaan, memverifikasi hanya satu transaksi diterima, cart checkout gagal tetap tersimpan, dan pesan stok aman tetap tampil.
- Status: implementasi dan regression smoke digabung dalam satu perubahan; CI dan production-mode staging menunggu. Ini hardening terbatas, bukan security signoff penuh.


## Verification update — ecommerce checkout and admin bootstrap (2026-12-27)
- Latest head `263278eae838a78c05a834a1b32ad3abe936e891` passed [CI run 52070392642](https://github.com/saipul12c/quoravel/actions/runs/52070392642): **11/11 jobs passed**. Coverage was **82.65%** against the 80% minimum. The run includes generated-project workflow smoke, Playwright + axe, packed 109-generator CLI checks on Ubuntu Node 20 and Windows Node 22, PostgreSQL 14, package integrity, build, lint, typecheck, and tests.
- Production-mode staging run [52070392652](https://github.com/saipul12c/quoravel/actions/runs/52070392652) passed, including isolated production smoke, Docker Compose validation/build, and staging container health check.
- The ecommerce checkout error-disclosure regression is now CI/staging verified: expected stock rejection retains its controlled message; unexpected transaction failures no longer expose raw exception details.
- The admin production-bootstrap regression is also covered by the preceding green verification: CI run [52068775801](https://github.com/saipul12c/quoravel/actions/runs/52068775801) passed 11/11 and staging run [52068775764](https://github.com/saipul12c/quoravel/actions/runs/52068775764) passed after the exact callback-scope correction.
- This closes verification for these focused corrections only. It is not a full security signoff. Continue bounded review of the remaining dedicated starters, final A/B/C/D generator dispositions, the 30-new-starter target, and later lifecycle/composition phases. PR #31 remains Draft and unmerged.


## Phase 1b audit findings — production provisioning gaps (2026-12-27)
Source inspection of the production migrations and registered routes confirmed four separate provisioning gaps. These are recorded as confirmed findings, not yet fixed:

1. **blog-app:** production migration creates users/posts/sessions but inserts demo accounts only outside production. The inspected routes have login/logout and author workflows, but no registration or initial-admin provisioning path.
2. **saas-app:** production migration creates users/teams/team_members/sessions but inserts demo accounts and demo team only outside production. The inspected routes require an authenticated user to create the first team and expose no registration/bootstrap route.
3. **ecommerce-app:** production migration creates users/products/orders but inserts demo admin/buyer and demo products only outside production. The inspected routes provide login and admin order management, but no registration or initial-admin provisioning route.
4. **api-app:** production migration creates an empty api_tokens table; demo-token is inserted only outside production. All write endpoints require bearer auth, but no token creation route or CLI/script was found in the inspected starter. README's one-time token display statement has no corresponding documented production command.

**Remediation decision:** add explicit, validated production bootstrap credentials for blog/SaaS/ecommerce; hash credentials and preserve demo seeds only in development/test. For api-app, add a non-public local CLI/one-time command that generates a high-entropy bearer token, stores only SHA-256 hash, and displays the raw token once. Add generated-project regression coverage for each path. Do not expose public unauthenticated provisioning endpoints.

These findings do not indicate authentication bypasses; they are production deployability/provisioning gaps. They are not fixed yet and must remain open until source, smoke tests, docs, full CI, and production staging verify the corrections. PR #31 remains Draft and unmerged.


## Production bootstrap remediation — blog, SaaS, ecommerce (2026-12-27)
- Implemented a production bootstrap administrator in the migrations for `blog-app`, `saas-app`, and `ecommerce-app`. Each requires a valid `BOOTSTRAP_ADMIN_EMAIL` and `BOOTSTRAP_ADMIN_PASSWORD` (minimum 12 characters); `BOOTSTRAP_ADMIN_NAME` is optional. Missing/invalid values stop the production migration with a clear configuration error.
- Passwords are hashed using Quoravel's `PasswordHasher`; demo account/team/product fixtures remain restricted to development/test. The SaaS bootstrap account is the initial user who can sign in and create the first team, then becomes its owner through the existing atomic team-creation flow.
- Updated each starter's `.env.example` and README with first-production-migration instructions.
- Extended the packed generated-project smoke to run each of the three production migrations twice against isolated SQLite databases: missing credentials must fail; valid credentials must create an admin account with a hashed password.
- Status: source, docs, and regression harness implemented; full CI and production-mode staging pending. Do not mark these findings verified until both pass.



## API production token issuance remediation (2026-12-27)
- Added `scripts/create-api-token.mjs` to the API starter and `npm run token:create`. The command loads the app environment, opens the configured SQLite or PostgreSQL connection, generates a 256-bit random `qrv_` token, stores only its SHA-256 hash, and prints the raw token once.
- Command usage: `npm run token:create -- --name deploy-service --user-id 1`. The subject ID is stored as the auth `sub` claim; this API-only starter has no local users table. The command does not create a public HTTP token endpoint.
- Updated the README with secret-handling guidance. Generated-project smoke creates an isolated production database, invokes the CLI with captured output, and verifies the stored token hash and subject without writing the raw token to CI logs.
- Status: implementation and regression added; full CI and production staging pending. Keep this finding open until both pass.


## Manifest composition CI regression correction (2026-12-27)
- Root cause: the lockfile stability regression test compared two different catalogs. The second catalog omitted the transitive `crypto` dependency and the `kind`/`provides` metadata, so the resolver correctly produced a different lockfile; the test incorrectly expected equality.
- Corrected the fixture to use the same three manifests and dependency metadata in a different input order. This now tests the intended invariant: deterministic lockfile output independent of catalog ordering.
- The same CI run confirmed the implementation passes build, lint, typecheck, package integrity, E2E, packed generator CLI smoke on Linux/Windows, and clean scaffold smoke. Unit/integration test jobs and coverage failed only because of this single manifest fixture assertion; staging production smoke passed.
- Follow-up validation: re-run full CI and coverage on the corrected fixture before treating the batch as green. No runtime behavior was weakened to satisfy the test.


## Transactional component lifecycle engine — implemented; CI pending (2026-12-27)
- Added `packages/manifest/src/lifecycle.ts` and exported it from the existing `@quoravel/manifest` entrypoint; no new workspace package or lockfile dependency was introduced.
- Added a versioned ownership registry contract (`.quoravel/components.json`) with component versions, file paths, generated content hashes, and owner reference lists. Registry validation rejects duplicate components/paths, unknown owners, malformed records, and unsafe paths.
- Added lexical path normalization that rejects absolute POSIX/Windows paths, traversal/empty segments, NUL bytes, and attempts to claim the internal registry path.
- Added adapter-driven install/uninstall transactions. Install refuses untracked pre-existing files and drifted owned files; shared files can gain another owner only when their current/generated hashes match. Uninstall removes a file only when the selected component is its final owner and the content still matches; shared or modified user files are preserved.
- File operations use an explicit atomic-write adapter contract and snapshot-based rollback. The registry is committed last; a failed operation restores prior file contents/absence and the prior registry. The adapter must implement path resolution without following symlinks outside the project root; CLI filesystem integration is not implemented yet.
- Added focused lifecycle tests for path safety, registry validation, shared ownership/refcounts, modified/untracked file protection, rollback, and safe uninstall.
- This batch is the reusable lifecycle engine only. CLI `add/remove/update/inspect/doctor`, dependency installation allowlists, project-level locking/concurrency control, and end-to-end generated-project integration remain open. Do not mark lifecycle complete until those adapters and tests exist.
- Verified green on PR head `e8930c0bb4ed2526f1ae10cfd8fe5d5645c17df0`: CI run `52106791805` (11/11 jobs passed) and staging run `52106791762` (production-mode SQLite smoke passed). PR remains Draft/Open and unmerged.


### Lifecycle test typecheck correction (2026-12-27)
- First lifecycle CI attempt exposed one TypeScript-only test error: the test called `.sort()` directly on the public readonly `preserved` array. Runtime implementation was not implicated.
- Corrected the assertion to sort a copied array and tightened registry validation to require canonical normalized stored paths.
- Correction commit: `741e7a11a87782fc01189dd5c885f6d02a85cea9`.
- Corrected-head verification completed: CI run `52106791805` passed all 11 jobs (build, lint/typecheck/test on Linux Node 20/22 and Windows Node 22, package integrity, coverage, E2E, ORM PostgreSQL, packed CLI smoke on Linux/Windows, clean install/scaffold); staging run `52106791762` passed production-mode SQLite deployment smoke. The intermediate canceled runs are not treated as failures.


## Lifecycle filesystem + project safety batch (2026-12-27) — CI/staging verified

Extended the existing `@quoravel/manifest` package without introducing a workspace package or dependency/lockfile churn.

Implemented in `packages/manifest/src/filesystem.ts` and `filesystem.test.ts`:

1. Node filesystem adapter rooted at a canonicalized project root.
2. Project-root containment checks for every owned path.
3. Symlink rejection for existing path segments and leaf entries.
4. `O_NOFOLLOW` on file reads where supported by the platform.
5. Regular-file checks before reading/removing owned paths.
6. Atomic replacement via unique same-directory temporary files and rename.
7. Temporary file permissions restricted to owner read/write and file content sync before rename.
8. SHA-256 content hashing compatible with the ownership registry hash contract.
9. Validated registry loading, including empty-registry behavior and corrupt-JSON diagnostics.
10. Validated atomic registry persistence at the reserved `.quoravel/components.json` path.
11. Exclusive project lifecycle lock using atomic directory creation.
12. Bounded lock wait/retry with actionable timeout diagnostics.
13. Owner-token verification before lock release; a foreign/replaced owner marker is not deleted.
14. Stale locks are not automatically removed, avoiding unsafe recovery while another process may still be active.
15. Read-only project inspection reports modified files, missing owned files, and active lock state without deleting user data.

Regression tests cover ordinary read/write/remove, symlink parent rejection, protected registry handling, stable SHA-256, lock contention/release, foreign owner protection, drift/missing-file diagnostics, and lock-state reporting.

**Important boundary:** this is the filesystem/locking/diagnostic adapter layer, not yet the complete user-facing lifecycle. CLI `add/remove/update/inspect/doctor`, package-manager allowlisting, integration of the project lock around every mutating transaction, stale-lock recovery UX, and generated-project end-to-end tests remain open. The adapter rejects symlink paths before operations, but concurrent hostile filesystem mutation outside Quoravel's lock is not a substitute for OS-level sandboxing. Do not claim production-grade race-proof filesystem isolation until the integration and platform tests pass.

CI run [52111898487](https://github.com/saipul12c/quoravel/actions/runs/52111898487) passed all 11 jobs; production staging run [52111898407](https://github.com/saipul12c/quoravel/actions/runs/52111898407) passed for commit `30bce8e1f58d7118647537c3c9045dc70468565a`. Keep PR #31 Draft/Open and do not merge without explicit approval.

- Follow-up integration: added disk-backed `installComponentInProject` and `uninstallComponentInProject` wrappers. Both acquire the project lock, load/validate the on-disk registry, run the existing rollback-capable transaction, and release the lock in `finally`.
- Added end-to-end adapter tests for successful disk-backed install/uninstall and preservation of user-modified files.
- The lock directory's `.quoravel` parent is also checked for symlink redirection before and after creation.

- Follow-up integration: added disk-backed `installComponentInProject` and `uninstallComponentInProject` wrappers. Both acquire the project lock, load/validate the on-disk registry, run the existing rollback-capable transaction, and release the lock in `finally`.
- Added adapter integration tests for successful disk-backed install/uninstall and preservation of user-modified files.
- The lock directory's `.quoravel` parent is checked for symlink redirection before and after creation.


## CLI lifecycle foundation — local component composition (2026-12-27) — implementation added; CI pending

The verified filesystem adapter is now exposed through the existing `@quoravel/cli` command entrypoint. No new workspace package was created.

Implemented:

1. Kept the published CLI free of a direct `@quoravel/manifest` runtime dependency: the CLI bundles shared manifest/lifecycle source modules, so standalone npm installation does not require an unpublished package.
2. Added the documented `quoravel.component.json` local component descriptor contract.
3. Added strict descriptor shape and `ApplicationManifest` validation.
4. Added safe relative source-path validation and symlink-safe source reads.
5. Added safe relative destination-path validation and duplicate destination rejection.
6. Added `quora add <directory>` for local component files only.
7. Added dependency preflight under the project lock, preventing a stale-registry race during install.
8. Added required dependency presence checks and supported version-range checks.
9. Added optional dependency warnings without silently treating missing optional dependencies as fatal.
10. Added component ID conflict checks against installed ownership records.
11. Added Node and Quoravel runtime compatibility checks.
12. Added explicit warnings when capability conflicts cannot be proven from ownership registry v1 (which does not persist installed capability metadata).
13. Added `quora remove <component-id>`, reusing ownership/hash-safe uninstall.
14. Added `quora remove <component-id> --dry-run` with a read-only removal preview under the project lock.
15. Added `quora list` for installed component IDs, versions, and owned-file counts.
16. Added `quora inspect [--json]` for registry, ownership, drift, and lock visibility.
17. Added `quora doctor` with non-zero exit status for active locks, modified files, and missing owned files.
18. Registered the commands in CLI help/dispatch.
19. Reserved the entire internal `.quoravel/` directory from component-owned destination paths so components cannot overwrite registry, lock, or internal metadata.
20. Kept the manifest root entrypoint runtime-neutral and exposed Node filesystem APIs only from `@quoravel/manifest/node`; the package build emits the corresponding lifecycle declarations. The CLI bundles these Node lifecycle source modules internally instead of adding an unpublished runtime dependency.
21. Added CLI regression tests for local install, missing dependencies, shared ownership, modified-file preservation, inspect/doctor drift reporting, traversal rejection, runtime mismatch, and ID conflicts.
22. Documented the descriptor schema and current safety boundaries in `docs/COMPOSABLE-COMPONENT-DESCRIPTOR-PR31.md`.

**Safety boundary:** `quora add` installs only explicitly declared local files. It does not invoke npm/pnpm, execute arbitrary scripts, download remote packages, or resolve capability conflicts from registry v1. External dependency allowlisting, remote registry integration, atomic component update, stale-lock recovery UX, and broader generated-project E2E remain open. This is an initial CLI lifecycle foundation, not completion of Phase 6.

The CLI batch is awaiting fresh CI and production staging on the corrected source head. CLI lifecycle imports use relative workspace source paths and are bundled into the published CLI artifact; no Vitest alias or new pnpm-lock dependency is required. PR remains Draft/Open.

- Updated `packages/cli/README.md` with command examples, local-only installation boundaries, and a link to the component descriptor/safety contract.

## CLI batch CI diagnosis and correction — 2026-12-27

- Initial expanded-head CI run [52118806287](https://github.com/saipul12c/quoravel/actions/runs/52118806287) failed; staging run [52118806337](https://github.com/saipul12c/quoravel/actions/runs/52118806337) passed. Do not count staging success as a substitute for CI.
- Root cause A: TypeScript workspace path mapping resolves `@quoravel/*` to each package's `src/index.ts`; it did not resolve the `@quoravel/manifest/node` subpath to `src/filesystem.ts`. This caused TS2307 and cascading implicit-any diagnostics in CLI lifecycle commands. Vitest also could not resolve that package subpath from source.
- Root cause B: adding `@quoravel/manifest` as a runtime dependency to the published CLI made isolated npm smoke tests request `@quoravel/manifest@0.2.0-beta.3` from npm, where the package is not yet published. The release-smoke harness intentionally packs a bounded published dependency set, and `scripts/release-smoke.mjs` is outside PR #31 scope (owned by merged PR #28); it must not be edited to hide this compatibility issue.
- Correction: the CLI now imports shared manifest/lifecycle source by relative workspace paths, allowing tsup to bundle those modules into the CLI artifact. This removes the unpublished runtime dependency and preserves standalone installation.
- Added robust CLI package-version lookup that walks parent directories from the bundled or source module location, so Quoravel engine constraints work in both source tests and packed CLI execution.
- Added a regression test for incompatible Quoravel engine constraints.
- Restored `pnpm-lock.yaml`, `tsconfig.json`, and `vitest.config.ts` to PR base `5c1318d38a5823438caf07e24683a3973c407dd1`; no unrelated workspace lockfile drift or package alias is retained.
- Corrected head is awaiting fresh CI and staging. Keep PR #31 Draft/Open.

## Corrected CLI lifecycle verification — 2026-12-27
- Corrected head `89605b026a43f199473cc61bb8dafbbbbd1ca82a` passed CI run [52121636413](https://github.com/saipul12c/quoravel/actions/runs/52121636413): **11/11 jobs passed**. This includes Linux Node 20/22 and Windows Node 22 lint/typecheck/tests, PostgreSQL 14 integration, Playwright + axe E2E, packed smoke for all 109 generator CLIs on Linux/Windows, clean install/scaffold, package integrity, build, and coverage **82.65%** (80% minimum).
- Production staging run [52121636386](https://github.com/saipul12c/quoravel/actions/runs/52121636386) passed its SQLite production-mode deployment smoke, Docker Compose validation/build, and staging container health check.
- This verifies the corrected CLI source-bundling boundary and current lifecycle baseline at that exact head. It does not complete Phase 1b, Phase 6, the 30-new-starter target, or the remaining security audit.

## Additional lifecycle lock ownership hardening — implementation awaiting verification
- Source review found a failure-path hazard in `acquireProjectLock`: after a non-`EEXIST` error, cleanup attempted recursive removal of the lock path without proving the current acquisition attempt created that directory. A permission/path error could therefore risk deleting a lock directory it did not own.
- Updated acquisition cleanup to capture the created directory's device/inode identity and remove it only if the path still refers to that exact directory. If identity cannot be proven, cleanup is skipped and the original error is preserved.
- Change commit: `4eef40d177710706f35ca6b9831eb3e6d703a2b8`.
- Fresh CI and staging are required on the new head. Keep PR #31 Draft/Open and do not merge without explicit approval.

## Next lifecycle batch — still open
- Atomic component update transaction (replace/add/remove owned files under one lock and rollback boundary).
- Explicit package-manager allowlist and safe dependency installation policy; no package manager or arbitrary script may run until this contract and tests exist.
- Multi-component composition integration tests, including shared files, dependency graph compatibility, conflicts and rollback.
- Generated-project lifecycle CLI E2E and stale-lock recovery UX.


## Transactional component update — implementation batch (2026-12-27)

- Added `updateComponentTransaction` to the existing `@quoravel/manifest` lifecycle primitives; no new workspace package or dependency was introduced.
- Update requires an already-installed component and a different target version. It validates the complete old ownership set before the first mutation, rejects modified/missing owned files, rejects untracked destination files, and blocks content changes to files shared with another component.
- The transaction reconciles added, replaced, obsolete, and shared files; updates the installed component version; writes the ownership registry last; and restores file/registry snapshots if a write fails.
- Added a disk-backed `updateComponentInProject` wrapper that holds the existing project lifecycle lock for the complete operation.
- Added `quora update <component-directory>`. It reads the same local `quoravel.component.json` descriptor contract as `quora add`, checks runtime/dependency constraints, and delegates all file mutations to the transactional lifecycle layer. It does not invoke a shell or package manager.
- Regression coverage added for successful version/file reconciliation, removal of obsolete owned files, preflight protection for user edits, shared-file conflict prevention, rollback on registry-write failure, and CLI-level update success/drift refusal.
- Remaining limitations: the component descriptor still has no package-manager execution contract; update does not install/remove npm dependencies, run migrations, or mutate application data. These must remain explicit future lifecycle phases rather than implicit shell execution.
- Verification status: implementation and tests added; fresh CI/staging verification is required for the resulting PR head. PR remains Draft/Open and must not be merged without explicit approval.


## CI failure analysis and correction — component update batch

- CI run `52129155487` exposed two regression-test defects, repeated across Linux/Windows and Node 20/22:
  1. The shared in-memory test adapter intentionally injects a write failure on write #3 for rollback tests. The successful update test also reaches write #3 (registry commit), so its fixture was incorrectly configured to fail. The helper now accepts a per-test failure index; the success fixture disables injection while rollback coverage retains the failure.
  2. The update transaction serialized the ownership registry with a literal backslash-n suffix instead of a newline, producing invalid JSON when the CLI test parsed `.quoravel/components.json`. Serialization now writes a real newline.
- The PostgreSQL integration job's test command failed for the same two lifecycle tests; the database log also included a missing integration-session relation during test execution, but the captured Vitest failure summary identifies the same two lifecycle tests as the failing suites. No separate database schema fix is inferred from that log alone.
- Coverage failure was downstream of the two failing tests; no coverage threshold was reduced.
- Corrections committed in `4985b0076fa5c6c925fef4a76b690a43dc87f3bf` and `59999286242c28093ecb35da8575b9e06af739a3`. Fresh CI and staging runs are required before declaring the batch verified.


## Lifecycle lock replacement-race hardening — 2026-12-28

- Review found that lock release checked the `owner.json` token but did not re-check the lock directory's device/inode identity captured during acquisition. A replaced directory containing a copied owner token could therefore pass the marker check.
- Lock release now verifies the directory is still the exact directory created by this acquisition before reading the owner marker or removing it. Replaced directories and symlink substitutions are refused and left untouched.
- Added a regression test that renames the acquired lock directory, creates a replacement with a copied owner ID, and asserts release refuses to remove either directory.
- This hardening does not add stale-lock auto-recovery; stale locks remain manual-review only. Fresh CI/staging required.


## Koreksi CI lock identity — 2026-12-28

- CI head `43dbc11d` mengungkap narrowing TypeScript yang hilang untuk identitas direktori lock. Setelah `lstat`/akuisisi sukses, identitas kini disalin ke konstanta terverifikasi sebelum closure `release()` dibuat; guard eksplisit mencegah closure terbentuk tanpa identitas.
- Assertion tes penggantian direktori dibuat case-insensitive karena pesan diagnostik diawali huruf kapital. Tidak ada perubahan perilaku keamanan dan tidak ada penurunan coverage threshold.
- CI sebelumnya gagal pada build/typecheck dan satu assertion test. Seluruh pemeriksaan harus dijalankan ulang setelah koreksi ini.


## Installed capability metadata and conflict enforcement — 2026-12-28

- Ownership registry v1 component entries now optionally persist a `provides` string list. This is backward-compatible: older entries with only `id` and `version` remain valid.
- `quora add` and `quora update` persist manifest-provided capabilities.
- `conflicts[].capability` checks installed components' declared `provides` metadata and blocks installation/update when a matching provider exists.
- Registry validation rejects malformed capability lists, whitespace-containing IDs and duplicate capabilities.
- Added CLI regression coverage for provider/conflict behavior and manifest lifecycle tests for persistence, legacy compatibility and invalid metadata.
- This remains declarative metadata: it does not install npm dependencies, execute hooks, or imply runtime behavior has been independently audited.


- CLI discovery/diagnostics now expose declared capabilities: `quora list` and human-readable `quora inspect` show providers, while JSON inspect preserves the registry's structured metadata. Regression coverage verifies the displayed capability list.


## Capability validation and update semantics — 2026-12-28

- Latest failed CI run `52191470391` exposed two concrete regressions: strict optional-property typing in the update registry map, and the CLI update test expecting the pre-capability registry shape even though `quora add` persisted an empty `provides: []` list.
- The update transaction now conditionally includes `provides` only when metadata is defined. Omitted metadata preserves existing capabilities; explicit `provides: []` clears them. The CLI add command also omits empty/unprovided metadata, retaining the legacy `{id, version}` registry shape.
- Capability IDs are now validated consistently as lowercase namespaced identifiers using dot/hyphen separators. Manifest validation rejects malformed/duplicate capabilities and malformed conflict capability IDs; ownership-registry validation applies the same grammar.
- Update conflict preflight ignores the component being updated, since conflict declarations apply to other installed components rather than itself.
- Added regression tests for capability grammar, duplicates, legacy registry shape, update preservation when metadata is omitted, and explicit capability clearing.
- No coverage threshold was changed. All changes require fresh CI and production staging before they can be marked verified.


## Direct lifecycle API capability preflight — 2026-12-28

- Follow-up source review found that the CLI validated capability metadata, but callers using the exported lifecycle transaction API directly could bypass that validation and persist malformed or duplicate `provides` values.
- Install/update transactions now validate component ownership metadata before mutating files and sort capability lists deterministically before registry persistence. Update continues to preserve omitted capability metadata and permits explicit empty arrays to clear it.
- Added direct lifecycle API regressions for deterministic ordering and rejection of malformed/duplicate capability IDs before any component file is written.
- This closes a validation gap at the reusable library boundary; it does not enable package-manager execution or multi-component atomic installation.


## Capability metadata and lifecycle API — verified (2026-12-28)

- Verified PR head: `20b9442544b9bd92e3ad81c8113c362b858bb2e6`.
- CI run [52219996253](https://github.com/saipul12c/quoravel/actions/runs/52219996253) completed successfully: all 11 jobs passed, including PostgreSQL 14 integration, Linux Node 20/22, Windows Node 22, coverage (82.65%; 80% minimum), build, package integrity, packed generator smoke on Linux/Windows, clean install/scaffold smoke, and Playwright + axe E2E.
- Production staging run [52219996348](https://github.com/saipul12c/quoravel/actions/runs/52219996348) completed successfully.
- The direct lifecycle API now validates capability metadata before filesystem mutation and persists capability IDs in deterministic order. Regression tests cover malformed/duplicate capability rejection before writes and deterministic ordering.
- Capability metadata remains declarative. Package-manager execution, arbitrary hooks, network installs, and atomic multi-component install remain disabled/not implemented.
- This verifies the capability/lifecycle batch at the exact head above; it does not complete Phases 1b, 2, 3, 7, or 8.
- Cross-PR boundary remains: PR #31 shares CLI dispatch/docs/lockfile paths with PR #34; integration must be reconciled deliberately. No PR #33 agent-engine source paths are in scope.
- PR #31 remains Draft/Open. No merge or publish without explicit user approval.

## Next implementation batch — priority

1. Start Phase 7 with audited, genuinely domain-specific starters; do not count generic preset wrappers or empty scaffolds.
2. Extend Phase 1b from source-manifest review into generated-project behavior and disposition evidence for all 109 generators.
3. Advance Phase 2/3 through shared contract validation and targeted modernization, avoiding duplicated starter and scaffold tests.
4. Continue Phase 4/5 with multi-component composition transactions and rollback tests; preserve the no-shell/no-package-manager boundary until a separate allowlist/trust model exists.
5. Reconcile PR #31 lifecycle CLI with PR #34's command registry before touching shared CLI entrypoints.


## Atomic multi-component installation — implementation awaiting CI (2026-12-28)

- Added `installComponentsTransaction` to the existing manifest lifecycle library; no new workspace package or dependency was introduced.
- Accepts a dependency-ordered component batch and installs each component through the existing validated install primitive.
- Wraps the full batch in an outer snapshot boundary: if any later component install or registry commit fails, all earlier file and ownership-registry changes are restored to the pre-batch state.
- Enforces one canonical ownership registry path for the whole batch, rejects empty batches, duplicate/already-installed component IDs, and inconsistent per-component registry paths before mutation.
- Preserves existing per-component path validation, capability validation, shared-file hash matching, and deterministic ownership registry ordering.
- Added regression tests for successful multi-component composition with shared-file reference counting, duplicate IDs rejected before writes, and rollback of all earlier components when a later registry commit fails.
- The caller must supply components in dependency-resolution order; this function does not itself resolve manifests or execute package-manager operations.
- Verification for the expanded head is pending. Do not mark the batch complete until full CI and production staging pass.


## Atomic multi-component install — CI and staging verified (2026-12-28)

- Verified head: `e503371e4bd437bfd30b510f6af99f7d4c87d3db`.
- CI run [52233538393](https://github.com/saipul12c/quoravel/actions/runs/52233538393): all 11/11 jobs passed.
- Production staging run [52233538352](https://github.com/saipul12c/quoravel/actions/runs/52233538352): production-mode SQLite smoke passed.
- Verified coverage remains 82.65% against the 80% minimum; no threshold was lowered.
- `installComponentsTransaction` is now verified for dependency-ordered batches, shared identical-file ownership, duplicate-ID preflight, and whole-batch rollback after a later component fails.
- This API is a library primitive only. Dependency resolution order is supplied by the caller; no package manager, shell, network, migration, or arbitrary component hook is executed. CLI batch composition is not yet exposed.
- Cross-PR integration constraint: PR #31 shares `packages/cli/src/index.ts`, `packages/cli/README.md`, and `pnpm-lock.yaml` with PR #34. Preserve both command surfaces and reconcile via the PR #34 command registry; do not replace the dispatch wholesale. PR #33 agent-engine paths remain outside scope.

## Phase 7 — dedicated starter expansion backlog (not counted as implemented)

The current inventory remains 10 starter directories, of which 6 are domain-specific applications and 4 are foundation/styling variants. The following 30 domains are candidates for new dedicated starters; they do not count toward the target until each has real domain models, workflows, routes, UI, validation, tests, generated-project smoke, and documentation:

1. Learning management / online courses
2. Appointment and clinic scheduling
3. Customer relationship management (CRM)
4. Project and task management
5. Inventory and warehouse management
6. Point of sale (POS)
7. Human resources and employee self-service
8. Recruitment and applicant tracking
9. Real-estate listings and property management
10. Hotel and accommodation management
11. Restaurant operations and table reservations
12. Food ordering and delivery
13. Logistics and shipment tracking
14. Fleet and vehicle maintenance
15. Event registration and ticketing
16. Community forum and moderation
17. Knowledge base and documentation portal
18. Newsletter and subscriber management
19. Podcast publishing
20. Personal portfolio and case studies
21. Job board and employer portal
22. Multi-vendor marketplace
23. Crowdfunding campaigns
24. Donations and nonprofit management
25. Survey and form management
26. Customer support/help desk
27. School and student information system
28. Gym and membership management
29. Subscription content / creator membership
30. Construction project and site management

Candidate selection must still pass overlap, package readiness, security, and generated-output audits. The first implementation should prove one vertical end-to-end before parallelizing additional starters. Do not create 30 shallow copies of a generic template.

## Phase 7 implementation gate

For each new starter, require:
- dedicated `starters/<domain>-app` source and a dedicated `create-quoravel-<domain>` wrapper/template mapping;
- domain-specific schema, authorization rules, validated workflows and server-rendered UI;
- migration up/down behavior and production bootstrap policy where an admin account is needed;
- unit/integration tests for business invariants and authorization boundaries;
- clean scaffold, install, typecheck, build, migration and runtime smoke;
- catalog evidence with explicit limitations (especially payments, health data, messaging and other integrations).


## Phase 1b — targeted domain-generator output classification (2026-12-28)

A source audit of 28 existing domain-named generator entrypoints found that all 28 currently call the generic `default-app` template through `create-quoravel/scaffold` and attach only preset metadata. The reviewed entrypoints are:

- `create-quoravel-booking`
- `create-quoravel-clinic`
- `create-quoravel-crm`
- `create-quoravel-course-platform`
- `create-quoravel-elearning`
- `create-quoravel-lms`
- `create-quoravel-school`
- `create-quoravel-inventory`
- `create-quoravel-pos`
- `create-quoravel-hotel`
- `create-quoravel-logistics`
- `create-quoravel-marketplace`
- `create-quoravel-helpdesk`
- `create-quoravel-knowledge-base`
- `create-quoravel-project-management`
- `create-quoravel-task-management`
- `create-quoravel-real-estate`
- `create-quoravel-travel`
- `create-quoravel-forum`
- `create-quoravel-community`
- `create-quoravel-portfolio`
- `create-quoravel-survey`
- `create-quoravel-hrm`
- `create-quoravel-healthcare`
- `create-quoravel-university`
- `create-quoravel-tutoring`
- `create-quoravel-quiz`
- `create-quoravel-restaurant`

This is a positive finding about the generator architecture, not a claim that these domains are implemented. Their names/features are not proof of domain behavior. They remain classification C (metadata/preset-only) until a dedicated domain starter is wired and its generated output passes domain-specific tests. The two candidate names `newsletter` and `event` did not have matching package directories in the audited tree and are not included in the 28.

### First vertical selection: learning management

The existing `create-quoravel-lms`, `create-quoravel-course-platform`, `create-quoravel-elearning`, `create-quoravel-school`, `create-quoravel-university`, and `create-quoravel-tutoring` wrappers all currently target `default-app`. Prefer upgrading one canonical LMS generator to a real dedicated learning starter, then decide whether adjacent wrappers should become documented aliases or retain distinct presets. Avoid creating duplicate packages for the same domain.

Initial implementation gate for the learning starter:
- course catalog and course detail;
- instructor-owned course authoring and lesson management;
- enrollment authorization and learner dashboard;
- lesson access restricted to enrolled learners;
- progress tracking with idempotent completion;
- validation and authorization tests for cross-user access;
- production admin bootstrap and safe demo-only seeds;
- generated-project install/build/migrate/runtime smoke.

Payment, video hosting, certificate issuance, and external learning integrations must be declared unavailable until real adapters exist.


## Disk-backed locked multi-component install (2026-12-28) — CI and staging verified

- Added `installComponentsInProject` in `packages/manifest/src/filesystem.ts`.
- The wrapper acquires the existing project lifecycle lock once, reads and validates the current ownership registry, runs optional registry preflight, delegates the full batch to `installComponentsTransaction`, and releases the lock in `finally`.
- Added disk-backed tests for shared-file owner tracking, clean post-install drift diagnostics, and lock release/no file mutation when duplicate component IDs fail preflight.
- The implementation is a library API; callers still supply dependency-ordered descriptors. It does not run package-manager, shell, migration, network, or hook execution.

## Manifest-resolved disk composition install — implemented, awaiting CI

- Added `installCompositionInProject` to `packages/manifest/src/filesystem.ts`. It calls the existing deterministic `resolveComposition` resolver, obtains dependency order from the resolver, maps each selected manifest to a matching file artifact, then performs the complete batch under one project lifecycle lock using `installComponentsTransaction`.
- Rejects empty roots, invalid/missing dependencies, runtime incompatibility, duplicate artifact IDs, missing selected artifacts, and artifacts that are not part of the resolved composition before filesystem mutation.
- While holding the lock, checks manifest conflicts against already-installed component IDs and persisted capabilities. The existing transaction still enforces duplicate-install rejection, path validation, ownership, shared-file hash equality, and full rollback.
- Returns the resolver's structured resolution (including deterministic lockfile data) together with the lifecycle result. This API does not yet persist a separate composition lockfile or expose a CLI command.
- Added regression tests for dependency-first resolution despite reversed artifact input order, empty roots, missing artifacts, runtime mismatch, and conflict with an already-installed capability.
- No package-manager execution, arbitrary hooks, migrations, network access, or application-data mutation is performed. CLI integration remains deferred until PR #34 command-registry overlap is reconciled.
- Fresh full CI and production staging are required for this batch; do not mark verified until both pass.


## Phase 7 — first dedicated domain starter: Learning Management System (2026-12-28)

**Status: Implemented; awaiting full CI and generated-project verification.**

The canonical existing `create-quoravel-lms` package previously selected `default-app`, so it was a generic starter with LMS preset metadata rather than an LMS implementation. The package is now reused and mapped to a new `starters/lms-app`; no duplicate generator package was created.

### Implemented domain behavior

- **Course discovery:** public catalog and course detail pages show published courses and lesson outlines.
- **Instructor authoring:** instructor/admin can create courses, add ordered lessons, and publish only after at least one published lesson exists.
- **Ownership:** only the course owner or admin can manage a course and its lessons; learners are explicitly denied authoring endpoints.
- **Enrollment:** authenticated learners can enroll; a unique database constraint prevents duplicate course enrollment.
- **Lesson authorization:** published lesson content is accessible only to an enrolled learner, course owner, or admin. Public visitors see the course outline, not lesson bodies.
- **Progress:** learners can mark a lesson complete; unique `(lesson_id, learner_id)` and `(course_id, learner_id)` constraints back atomic `INSERT ... ON CONFLICT DO NOTHING` writes, so repeated/concurrent enrollment and completion requests converge without duplicate rows.
- **Input and login safety:** course/lesson authoring enforces bounded title, summary, body and position values; login attempts are rate-limited.
- **Production provisioning:** production migration requires valid bootstrap admin credentials (password minimum 12 characters). Demo instructor, learner, course and lessons are inserted only outside production.
- **Generated-project workflow smoke:** draft privacy, instructor creates course and lesson, learner authoring denial, publish, anonymous lesson-body privacy, enrollment denial before registration, learner enrollment, protected lesson access, duplicate enrollment/completion idempotency, and learner dashboard progress are checked.
- **Template distribution:** `sync-template.mjs` copies `lms-app` to `create-quoravel-lms/template`; package files include the template and prepack runs both manifest preparation and template synchronization. Template parity and generated-project smoke inventories now include LMS. The workspace lockfile now contains the `starters/lms-app` importer matching the existing blog foundation, so frozen installs remain deterministic.

### Explicitly not implemented

Payment processing, video hosting, certificates, quizzes/exams, notifications, learning analytics and external learning integrations are not included. The starter is a functional LMS foundation, not a production commercial course platform.

### Verification gate

- [x] Full CI on the verified head: 11/11 jobs passed.
- [x] Packed `create-quoravel-lms` and generated-project install/typecheck/build/migrate smoke passed.
- [x] Production bootstrap rejects missing credentials and creates an admin with a password hash when valid credentials are supplied.
- [x] Generated runtime workflow smoke passed for draft privacy, instructor/learner role boundaries, publishing, enrollment authorization, lesson access, concurrent duplicate requests and dashboard progress.
- [ ] Optional follow-up: add focused direct database assertions for exact row counts after concurrent enrollment and completion; current generated-project smoke already checks concurrent duplicate requests and stable dashboard output.

Catalog count is 11 starter directories (8 domain-specific applications, 3 foundation/styling variants), with **one new dedicated starter CI/staging-verified**; 29 additional dedicated starters remain toward the target of 30.

### LMS inventory regression found during CI (2026-12-28)

The first LMS CI attempt reached the test suite but failed one pre-existing inventory assertion in `tests/starter-manifest-integrity.test.ts`: it still expected exactly 10 starter directories. The actual new inventory is 11. Updated the assertion to 11; this was a stale count, not an application test or coverage-threshold issue. The rest of that run was cancelled after the failure. A fresh full CI and staging run on the corrected head is still required.


### LMS enrollment route correction (2026-12-29)

The generated-project smoke exposed an actual HTTP 400 (`Kursus tidak valid.`) on learner enrollment; all other CI jobs and production staging passed. The route originally accepted a numeric course ID (`POST /courses/:id/enroll`), while the learner already navigates via the canonical public course slug. Changed enrollment to `POST /courses/:slug/enroll` and resolve the published course by its canonical slug before writing the unique enrollment row. Updated generated smoke to use the same slug from the public course URL. This removes a redundant ID extraction boundary and aligns enrollment with the public course resource. The failure response now includes HTTP status, redirect location and a bounded response body for future diagnosis. **Status: fix committed, awaiting fresh full CI and staging; LMS is not yet CI-verified.**


### LMS enrollment CI diagnosis and correction (2026-12-29)

- CI run [52494275333](https://github.com/saipul12c/quoravel/actions/runs/52494275333) and staging run [52494275367](https://github.com/saipul12c/quoravel/actions/runs/52494275367) completed: staging passed, CI failed in typecheck and generated LMS project typecheck.
- The exact compiler error was `starters/lms-app/routes/web.ts(80,8): TS2304 Cannot find name 'id'`. The slug route migration changed the lookup to `course` but retained the previous numeric variable in the enrollment insert. The course-detail form also still generated the old numeric enrollment URL.
- Corrected the insert to use the resolved `course.id` and changed the rendered form action to `/courses/${course.slug}/enroll`, matching the route and generated smoke contract.
- No test threshold was lowered and no unrelated starter/PR-owned files were changed. **Status: correction committed; fresh full CI and staging are required before LMS can be marked verified.**


## LMS first-vertical verification — CI and production staging passed (2026-12-29)

- Verified source head: `fd6e98c089571822359fc5924021c1cfc2d178c1`.
- Full CI run [52499143670](https://github.com/saipul12c/quoravel/actions/runs/52499143670): **11/11 jobs passed**. This includes Build, packed generator CLI smoke on Ubuntu/Node 20 and Windows/Node 22, PostgreSQL 14 ORM integration, package integrity, clean install/scaffold release smoke, Playwright + axe E2E, lint/typecheck/tests on Ubuntu Node 20/22 and Windows Node 22, and coverage.
- Coverage observed: **82.65%** against the unchanged 80% minimum.
- Production-mode SQLite staging run [52499143682](https://github.com/saipul12c/quoravel/actions/runs/52499143682): **passed**.
- The previously failing generated LMS enrollment smoke now passes after the slug route, form action and resolved `course.id` binding were aligned.
- LMS is now counted as **one CI/staging-verified new dedicated starter**. This does not mean the 30-starter expansion is complete; 29 additional dedicated starters remain.
- Scope remains deliberately limited: no payment gateway, video hosting, certificates, exams, notifications, analytics or external learning integrations are claimed.

### Next LMS hardening review items

- Add direct database-level assertions that concurrent enrollment and progress requests leave exactly one row per unique key (the generated smoke already sends duplicate requests concurrently and checks stable dashboard output).
- Review foreign-key enforcement and delete/update lifecycle semantics before claiming relational integrity; current starter is a foundation, not a complete commercial LMS.
- Add cross-learner and cross-instructor authorization regression coverage for every resource route before expanding instructor/admin workflows.


### LMS concurrency smoke strengthened (2026-12-29) — awaiting CI

- Changed generated LMS workflow smoke so the **first** enrollment is issued as three simultaneous requests, rather than first creating an enrollment and then sending duplicates.
- Changed the **first** lesson-completion write to three simultaneous requests for the same learner/lesson.
- Added direct SQLite assertions against the generated project's database: after concurrent enrollment there must be exactly one `(course_id, learner_id)` row and zero progress rows; after concurrent completion there must be exactly one `(lesson_id, learner_id)` progress row.
- The assertions use the generated app's own `DB_DATABASE` and the packed generated project's installed `better-sqlite3`; they do not access repository databases or external services.
- This is additional hardening beyond the already-passing generated workflow smoke. Existing LMS verification remains recorded for head `fd6e98c089571822359fc5924021c1cfc2d178c1`; this stronger concurrency regression is **pending fresh CI and staging** and must not be reported as passed until then.


## Second dedicated starter vertical selected — CRM (2026-12-29)

- Selected the existing `create-quoravel-crm` generator as the next vertical; its current entrypoint still scaffolds `default-app` with preset metadata, so it is not a CRM implementation and does not count toward the 30-starter target.
- Reuse the existing generator package and create one canonical `starters/crm-app` template; do not create a duplicate generator package.
- Initial domain acceptance gate:
  - authenticated workspace access with owner/admin/member roles and tenant isolation;
  - contact/company records with bounded validation, search and pagination;
  - lead/deal pipeline with explicit stages, amounts/currency and stage history;
  - task/activity timeline associated with contacts and deals;
  - owner-scoped CRUD and cross-tenant denial tests;
  - production bootstrap admin credentials and development-only fixtures;
  - generated packed-project install, typecheck, build, migrate, runtime and domain workflow smoke.
- Explicit exclusions until real integrations exist: email delivery/synchronization, calendar sync, telephony, external enrichment, marketing automation and payment/billing providers.
- Status: **selected and scoped, not implemented**. LMS remains the only newly added dedicated vertical verified so far; CRM must not be counted until its complete gate passes.


## 29 additional domain blueprints — 2026-12-30

Added `docs/STARTER-EXPANSION-BLUEPRINTS-PR31.json` with 29 domain-specific implementation contracts, including CRM as the next vertical. These are **blueprints only**, not completed starter applications and do not change the implemented-starter count. Each contract defines domain workflows and security/acceptance gates. Implementation should reuse existing generator packages, create a dedicated starter/template mapping, and pass generated-project install, typecheck, build, migration, runtime and domain workflow smoke before counting.


### SaaS workspace input-boundary hardening (2026-12-30)

- Added server-side maximum length validation for team names (2–80 characters); browser attributes are not treated as a security boundary.
- Added positive safe-integer validation for team route identifiers before querying membership, preventing malformed IDs from reaching the ORM lookup.
- Extended the generated-project SaaS workflow smoke to verify overlong team names are rejected without persistence and malformed team IDs redirect safely.
- This hardens the existing SaaS starter only; it does not count as a new domain starter and does not claim billing-provider integration.
- Status: implemented; fresh CI and staging are required before marking this change verified.


## CRM dedicated starter implementation (2026-12-30) — awaiting CI

- Reused the existing `create-quoravel-crm` package; it now scaffolds `crm-app` instead of `default-app` plus preset metadata.
- Added `starters/crm-app` with workspace membership, companies, contacts, deals, constrained pipeline stages, deal stage history and activity timeline.
- CRM routes require authentication and workspace membership. Company/contact/deal/activity references are queried with the active `team_id`; cross-workspace references are rejected.
- Input validation bounds company/contact/deal/activity fields, validates email, constrains currencies and stages, and rejects invalid linked IDs.
- Deal stage update and history append run in one database transaction.
- Production migration requires bootstrap admin credentials and creates an initial workspace. Demo records and a second-tenant regression fixture exist only outside production.
- Generated-project smoke packs the CRM generator and checks company/contact/deal/activity workflow, stage-history database rows, cross-tenant workspace denial and foreign-company relation rejection.
- Explicit exclusions: full edit/delete UI, invitations/role administration, global search/pagination, email/calendar/telephony/enrichment/marketing/payment integrations. Current list views cap displayed rows at 50; this is not represented as complete pagination.
- Status: **implemented-awaiting-CI**. CRM does not count toward the 30-starter target until generated-project smoke, full CI and production staging pass.


### CRM typecheck correction (2026-12-30)

- Ubuntu Node 22 typecheck found six call sites where router path parameters are typed `string | undefined`, while the CRM ID parser accepted only `string`.
- Updated the parser to accept optional route parameters and return the invalid-ID sentinel for missing, malformed, non-positive or unsafe values. The existing workspace middleware still rejects invalid IDs before the route handler runs.
- Updated the inventory summary to report 12 starter directories.
- No typecheck rules or quality thresholds were weakened. Fresh CI and staging are required.

### CRM generated-project TypeScript configuration correction (2027-01-01)

- Fresh CI run [52733436510](https://github.com/saipul12c/quoravel/actions/runs/52733436510) passed coverage (82.65%), build, package integrity, all-109 packed generator CLI smoke on Ubuntu Node 20 and Windows Node 22, E2E, lint/typecheck/tests on Ubuntu Node 20/22 and Windows Node 22, and PostgreSQL integration. Production staging run [52733436454](https://github.com/saipul12c/quoravel/actions/runs/52733436454) passed.
- The generated-project gate exposed a real CRM packaging defect: the generated CRM project had no `tsconfig.json`. Running the required standalone `tsc --noEmit` therefore printed compiler help and exited with code 1. Other generated starters already carry a strict project config.
- Added `starters/crm-app/tsconfig.json`, matching the strict standalone TypeScript settings used by the other full-stack starters. The existing template sync and byte-for-byte archive parity gate will carry and verify this file in the CRM generator archive.
- Correction commit: `6318ba3c6b36d074fa4d6a7a592a5f587e5942c9`.
- CRM remains **awaiting fresh generated-project smoke, full CI and staging** on the corrected head. Do not count it as verified until those pass. No quality gate was weakened.


## CRM dedicated starter verification (2027-01-01)

- Corrected generated CRM projects now include a strict standalone `tsconfig.json`; the generated-project typecheck no longer falls through to TypeScript help output.
- Full CI run [53138615890](https://github.com/saipul12c/quoravel/actions/runs/53138615890) passed **11/11 jobs**. Production staging run [53138615909](https://github.com/saipul12c/quoravel/actions/runs/53138615909) passed.
- Verified gates include frozen-lockfile install, build, package integrity, 109 packed generator CLIs on Ubuntu Node 20 and Windows Node 22, generated dedicated-project install/typecheck/build/migrate, Playwright + axe E2E, lint/typecheck/tests across supported matrix jobs, PostgreSQL 14 integration, and coverage **82.65%** against an 80% minimum.
- CRM generated-project workflow smoke verified company/contact/deal/activity operations, deal-stage history persistence, cross-workspace access denial and cross-workspace relation rejection.
- Catalog source starter count is now 12 (9 domain applications plus LMS and CRM counted among the application set; 3 foundation/styling entries). Dedicated generated outputs and packed template parity now cover 11 generators.
- The 30-new-starter roadmap now counts **2 verified new verticals (LMS and CRM)** and has **28 remaining**. Blueprint-only candidates remain uncounted.
- LMS first-write concurrency checks (three concurrent enrollment requests and three concurrent lesson-completion requests with exact SQLite row assertions) are also verified by the same fresh generated-project CI run.
- CRM known limitations remain: no complete edit/delete UI, no invitations/role administration, no global search or full pagination, and no external integrations. Passing CI does not remove those product-scope limitations.

## Next vertical selection — Helpdesk (2027-01-01)

- Audited `packages/create-quoravel-helpdesk/bin/index.js`: it still scaffolds `default-app` with metadata-only preset fields (ticketing, agent queue and knowledge base are advertised but not implemented as domain workflows).
- Audited its package manifest: it currently distributes only `bin`, README and changelog; no dedicated template is included.
- Decision: Helpdesk is the next candidate, but it must reuse `create-quoravel-helpdesk` rather than add a duplicate generator package. Its dedicated starter must implement real ticket lifecycle, workspace/agent authorization, assignment, priorities/statuses, comments and audit history before the generator is switched from the generic preset.
- No Helpdesk implementation is counted yet. Acceptance includes tenant isolation, authorization tests, generated-project install/typecheck/build/migrate/runtime and domain workflow smoke, full CI and staging.


## Generic preset documentation correction — Helpdesk and Inventory (2027-01-01)

- Rechecked `create-quoravel-helpdesk` and `create-quoravel-inventory`: both entrypoints still select `default-app`, use the umbrella `create-quoravel` template, and write preset metadata only. Neither has a dedicated domain template or domain workflow implementation at this point.
- Updated both package descriptions and READMEs to state the real generated behavior and explicitly list missing domain workflows. This avoids presenting metadata labels as implemented ticketing or inventory functionality.
- Existing CLI names, commands, dependencies, preset slugs, and scaffold output contracts are unchanged. No lockfile changes were required.
- Helpdesk remains the next planned dedicated vertical; Inventory remains a subsequent candidate. Neither counts toward the 30-starter target until dedicated domain implementation and all generated-project quality gates pass.


### Generator classification reconciliation after CRM upgrade

- The original 100 generic metadata-only presets included `create-quoravel-crm`. After it became a dedicated starter, the current preliminary classification is **99 metadata-only presets + 10 dedicated generators awaiting final disposition review = 109 total**.
- CRM is now classified as a dedicated generated starter for inventory purposes, with generated-project domain smoke, standalone typecheck/build/migrate, packed template parity, full CI and staging evidence. Its final A/B disposition remains intentionally unassigned until the security review is complete.
- Historical audit snapshots and counts are preserved as historical evidence; only current aggregate counts were reconciled.


## Verification reconciliation — composition lifecycle and CRM (2027-01-02)

- Rechecked the current PR #31 head `def66f7e31eda41e5af3b3e80829158abd2a3cc4`: CI run [53160657135](https://github.com/saipul12c/quoravel/actions/runs/53160657135) completed successfully with **11/11 jobs**, and production-mode staging run [53160657101](https://github.com/saipul12c/quoravel/actions/runs/53160657101) passed.
- CI includes package integrity, coverage (82.65% against an 80% minimum), PostgreSQL integration, packed generator CLI smoke on Ubuntu Node 20 and Windows Node 22, clean install/scaffold release smoke, build, E2E/axe, and Ubuntu Node 20/22 plus Windows Node 22 lint/typecheck/test.
- The resolved composition lifecycle implementation is now recorded as **ci-and-staging-verified**. Its verified behavior includes dependency-first resolution, exact selected-artifact matching, runtime preflight, installed ID/capability conflict checks under the project lock, and one atomic rollback boundary. The API returns deterministic lockfile data; a persisted lockfile and package-manager/shell execution remain out of scope.
- CRM is confirmed **ci-and-staging-verified**; the earlier sections marked CRM awaiting CI are historical and superseded by the CRM verification entry above and the current passing head.
- Current starter inventory remains 12 directories: nine domain applications plus LMS and CRM, and three foundation/styling starters. Two of the 30 target new dedicated domain starters are verified; 28 remain. The Helpdesk candidate is still not implemented and is not counted.
- PR #31 remains Draft/Open. No merge or publish was performed.
