# PR #31 — Composable Website Starter Ecosystem

## Goal

Make Quoravel website starters and compatible Quoravel packages composable: users can add, remove, update, inspect, and validate starters/packages without damaging other installed components. Expand the catalog by **at least 30 new website starters**, in addition to the existing starter catalog.

## Isolation contract (must hold throughout this PR)

- Work only on `feat/composable-website-starters-pr-31`, branched directly from `main`.
- Do not cherry-pick, merge, rebase, reset, or push to PR #28 or PR #30 branches.
- Do not edit QAE/native model, tokenizer, training, inference, or PR #28-owned files.
- Do not edit PR #30-owned AI package files or its branch. Consume released/current public package contracts only; if a required contract is not yet available on `main`, add a narrow compatibility adapter or defer that integration rather than copying PR #30 work.
- Do not modify `main` directly. Keep this PR Draft until its own quality gates pass.
- Keep commits minimal: group coherent changes; avoid cosmetic or one-file commits.

## Existing catalog baseline (not counted toward the 30)

The current starter families already described in the project are: Admin Dashboard, Authentication, Blog/CMS, E-commerce, SaaS, Frontend/Website, Tailwind/UI, Web Application, API Starter, and Backend Application. Before generating files, audit the actual repository catalog and preserve existing names/paths. Do not create duplicates under alternate names.

## New website starters (30 minimum; all additional to the baseline)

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

Each starter must be a usable, independently scaffoldable website—not merely a renamed preset. The audit may refine names to avoid overlap with existing real starters, but the final count must remain at least 30 genuinely new starters.

## Architecture and implementation plan

### Phase 0 — Repository inventory and boundary audit
- Enumerate all existing starters, generators, templates, package manifests, workspace scripts, and starter-related tests from `main`.
- Identify shared files and ownership boundaries for PR #28 and PR #30 from their PR file lists.
- Record existing package lifecycle/module/provider APIs available on `main`; do not assume unmerged PR APIs exist.
- Produce a machine-readable catalog with stable IDs, categories, capabilities, package dependencies, and compatibility metadata.

### Phase 1 — Starter and package manifests
- Define a versioned, validated manifest schema for each starter and composable package.
- Declare stable IDs, package name/version/range, peer/optional dependencies, capabilities, conflicts, required environment keys, routes, config namespaces, migrations, assets, scripts, and lifecycle hooks.
- Support dependency graph validation, semver compatibility, optional features, capability requirements, and deterministic install plans.
- Keep package-manager operations explicit and safe; never execute arbitrary shell commands supplied by a manifest.

### Phase 2 — Composition and lifecycle engine
- Implement add/remove/update/inspect/doctor operations over a project manifest/lockfile.
- Resolve dependency graphs deterministically; detect cycles, incompatible versions, missing capabilities, duplicate route ownership, config-key collisions, migration collisions, asset collisions, and incompatible framework/runtime requirements before mutation.
- Install/remove only files and resources owned by the selected component, tracked by a generated ownership manifest.
- Make operations transactional: preflight, stage changes, validate, commit changes, and roll back on failure.
- Removing a starter must not silently remove shared dependencies still used by another starter. Offer explicit safe cleanup only when reference counts reach zero.
- Preserve user edits: detect drift from generated hashes and refuse destructive overwrite unless the user explicitly selects a safe resolution.
- Ensure uninstall reverses registered lifecycle hooks and removes only owned routes, registrations, migrations (never destructive data rollback by default), and generated assets.

### Phase 3 — CLI and developer experience
- Provide `quoravel starter list/info`, `quoravel add`, `quoravel remove`, `quoravel update`, `quoravel inspect`, and `quoravel doctor`.
- Support adding multiple starters in one operation and explain the resolved dependency graph and planned file changes before applying.
- Keep package-manager integration aligned with pnpm/workspace conventions; do not confuse physical package installation with runtime registration.

### Phase 4 — Build the 30+ new starters
- Generate all new starters from shared, tested foundations while retaining domain-specific routes, data models, UI, validation, docs, and tests.
- Each starter includes README, manifest, env example, secure defaults, responsive/accessibility baseline, error/loading/empty states, tests, and a clean scaffold/build path.
- Reuse shared auth, UI, database, storage, email, and observability packages through declared contracts; avoid copying implementations between starters.
- Add composition examples for valid combinations (for example docs + knowledge base, LMS + course marketplace, CRM + helpdesk) and negative tests for incompatible combinations.

### Phase 5 — Validation and release readiness
- Validate every starter independently with clean install, scaffold, typecheck, lint, test, build, and smoke test.
- Validate representative multi-starter combinations and add automated pairwise/compatibility tests.
- Test add/remove/update idempotency, rollback, shared dependency reference counting, user-edit preservation, lockfile reproducibility, and package manager failure handling.
- Run security checks for path traversal, manifest injection, unsafe scripts, secret leakage, and destructive migration behavior.
- Verify PR #31 changed-file list contains no PR #28/PR #30-owned files and that their branches/PR metadata remain untouched.
- Keep PR Draft until all required checks and starter coverage thresholds pass.

## Definition of Done

- [ ] Actual starter inventory is documented and duplicate-free.
- [ ] Versioned starter/package manifest schema and catalog exist.
- [ ] Safe dependency resolution and conflict detection are tested.
- [ ] Add/remove/update are transactional, idempotent, and ownership-aware.
- [ ] Shared dependencies remain while referenced; removal preserves user data and edits.
- [ ] CLI list/info/add/remove/update/inspect/doctor are documented and tested.
- [ ] At least 30 genuinely new website starters exist beyond the baseline and each scaffolds/builds independently.
- [ ] Representative compositions work and incompatible compositions fail with actionable diagnostics.
- [ ] CI, security, package integrity, clean-install, and staging smoke tests pass.
- [ ] No changes to PR #28 or PR #30 branches/files; no merge or publication is performed by this PR.

## Delivery strategy

Implement in coherent milestones on this isolated branch. Keep the PR Draft during development. Prefer a small number of meaningful commits, and report actual completion counts and test evidence rather than marking planned work complete prematurely.
