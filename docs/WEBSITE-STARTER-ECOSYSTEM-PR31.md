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

1. **Repository inventory and boundaries:** audit actual starters, generators, templates, manifests, workspace scripts, tests, and PR #28/#30 changed-file ownership. Produce a machine-readable catalog. The ten starter families listed in the plan are provisional baseline labels until verified against repository contents.
2. **Compatibility and dependency intelligence:** versioned compatibility metadata for Quoravel/runtime/framework/Node/package manager; required, optional, peer and shared dependencies; provided/required capabilities; conflicts/replacements; semver ranges; compatibility matrix; deterministic dependency graph; cycle, route, config, asset, migration and runtime collision detection; actionable conflict resolution.
3. **Manifest and registry contracts:** validated, versioned manifests with stable IDs, versions, capabilities, dependencies, environment requirements, routes, config namespaces, migrations, assets, scripts and lifecycle declarations. Registries for website starters, packages, feature modules, integrations, themes/design systems, and templates. Registry entries need provenance, integrity metadata, compatibility declarations and safe update policy.
4. **Transactional composition/lifecycle engine:** deterministic preflight and preview, staged changes, validation, atomic commit and rollback. Add/remove/update/inspect/doctor operations; project manifest and reproducible lockfile; multi-starter composition; dependency reference counting; idempotency; explicit package-manager integration. Never execute arbitrary manifest-provided shell commands.
5. **Safe uninstall and user-data protection:** ownership manifest and generated-file hashes; drift detection; preview and backup before destructive operations; preserve user-modified files; remove only resources owned by the selected component; retain shared dependencies while referenced; never delete application data or perform destructive database rollback automatically. Failed operations must restore the prior project state.
6. **Database and migration management:** per-component migration namespaces, dependency ordering, schema/table collision detection, version tracking, preflight, backup/restore guidance, reversible code-level migrations where safe, and explicit operator confirmation for destructive data operations. Uninstall removes registrations/owned code but preserves user data by default.
7. **Installation modes and project composition:** standalone starter, composition of multiple starters, and separately installable feature/package modules. Provide installation preview, profiles, optional feature toggles, composition export/import, lockfile reproducibility, and offline-capable local registry/cache where feasible.
8. **CLI and developer experience:** `quoravel starter list/info`, `quoravel add`, `remove`, `update`, `inspect`, and `doctor`; preview/dry-run; explain dependency graph and file changes; report conflicts and safe resolutions; distinguish package installation from runtime registration.
9. **Starter catalog:** add the 30 new starters below, after auditing and de-duplicating against actual repository content. Each must be genuinely domain-specific and independently scaffoldable/buildable, not a renamed generic preset.
10. **Quality and release:** consistent architecture; responsive and accessible UI; loading/error/empty states; secure backend validation; schema/migrations and API contracts where applicable; README, env example, configuration and deployment guidance; unit/integration/smoke tests; clean scaffold/build path. Define Basic/Standard/Advanced tiers honestly—do not present a scaffold as a complete enterprise product.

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

Potential future expansion (not part of the 30 minimum; audit for overlap before adoption): healthcare/clinic, school/university, banking, insurance, legal services, government services, restaurant reservation, fitness/gym, property management, logistics/delivery, fleet, manufacturing, ERP, POS, survey/form builder, link management/URL shortener, and crowdfunding.

## Delivery phases

- **Phase 0 — Audit:** actual repository catalog, naming/duplication, package contracts on `main`, PR ownership boundaries, toolchain and test baseline.
- **Phase 1 — Contracts:** machine-readable catalog, manifest schema, registries, compatibility matrix, lockfile and dependency resolver.
- **Phase 2 — Safety engine:** preview, transactional add/remove/update, ownership/drift tracking, rollback, shared dependency accounting, data/migration protection.
- **Phase 3 — CLI and composition:** commands, dry-run, diagnostics, profiles, feature modules, export/import and offline cache foundations.
- **Phase 4 — Starters:** implement the 30 domain-specific starters and representative composition examples.
- **Phase 5 — Verification:** independent scaffold/build/test for every starter, composition matrix, security, package integrity, clean-install and staging smoke tests.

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
