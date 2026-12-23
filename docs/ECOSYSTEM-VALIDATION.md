# Ecosystem validation guide

This guide describes automated checks used before a Quoravel beta release. A
green CI run proves only the checks that actually ran; it does not replace
registry, credential, browser, or production-environment QA.

## Automated package checks

Run from the repository root:

```sh
pnpm install --frozen-lockfile
pnpm lint
pnpm typecheck
pnpm check:cycles
pnpm test
pnpm test:coverage
pnpm build
pnpm check:publint
pnpm check:types
pnpm check:pack
pnpm --filter default-app build
pnpm test:e2e
```

- `publint` checks package metadata and published entry points.
- `attw` checks TypeScript declaration compatibility for ESM consumers.
- `npm pack --dry-run` verifies files included in each package archive.
- The starter build verifies the workspace template, not a fresh npm registry install.

## Manual release gates

Before publishing, verify:

1. The npm scope and package names are owned by the intended publisher.
2. The `npm-publish` GitHub Environment and trusted publishing configuration are correct.
3. A clean environment can install `create-quoravel@beta` from npm.
4. The generated app can install, build, start, serve a request, and stop cleanly.
5. Keyboard navigation and supported browsers are tested and recorded.
6. Production deployments use unique secrets, secure cookies, and a supported database.

Never record secret values in CI logs or this repository.
