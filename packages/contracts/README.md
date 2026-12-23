# @quoravel/contracts

Leaf package containing shared TypeScript contracts, environment types, error
envelopes, and globally registered dependency-injection tokens.

## Design rules

- This package must not import another `@quoravel/*` package.
- Keep runtime exports limited to stable shared values such as `TOKEN`.
- Prefer structural interfaces so applications can provide compatible adapters.
- Treat additions to public interfaces as API changes and document compatibility.

## Build

```sh
pnpm --filter @quoravel/contracts build
```
