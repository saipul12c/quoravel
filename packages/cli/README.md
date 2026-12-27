# @quoravel/cli

Perkakas baris perintah `quora`: scaffold proyek baru, dev server dengan reload, build produksi dengan gerbang ukuran bundel, dan migrasi database.

## Instalasi

```bash
npm install @quoravel/cli@beta
```

## Contoh

```ts
npx quora new my-app
cd my-app
npx quora migrate
npx quora dev
npx quora build
```

## Component lifecycle (local descriptor)

Quoravel CLI can install and remove local components using the ownership-aware lifecycle engine:

```bash
quora add ./components/example-widget
quora list
quora inspect
quora remove example.widget --dry-run
quora remove example.widget
quora doctor
```

A component directory must contain `quoravel.component.json` with a validated `manifest` and explicit `files` source-to-destination mapping. The first version installs local files only; it does not download packages, run component scripts, or invoke npm/pnpm. Required component dependencies must already be present in the project's Quoravel ownership registry.

See [the component descriptor and safety contract](../../docs/COMPOSABLE-COMPONENT-DESCRIPTOR-PR31.md).

## Dokumentasi

- [README ekosistem](https://github.com/saipul12c/quoravel#readme)
- [Dokumentasi & arsitektur](https://github.com/saipul12c/quoravel/tree/main/docs)

## Lisensi

MIT
