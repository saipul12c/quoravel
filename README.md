# Quoravel

> **Versi repository: 0.2.0-beta.1 — Public Beta.** Seluruh paket tetap berstatus beta; versi ini belum merupakan rilis stabil. Riwayat beta pertama: `0.1.0-beta.1`. Lihat [panduan rilis](docs/RELEASE.md) untuk status versi dan verifikasi npm registry.

Ekosistem **full-stack web framework** terpadu untuk TypeScript yang menggabungkan DX ekspresif ala Laravel di backend dengan UI reaktif *fine-grained* (signals, tanpa Virtual DOM) di frontend.

```bash
npx create-quoravel@beta my-app
cd my-app
npx quora dev
```

## Paket

| Paket | Peran |
| :--- | :--- |
| `@quoravel/contracts` | Kontrak antarmuka & tipe dasar lintas paket. |
| `@quoravel/core` | Service container (IoC), lifecycle aplikasi, konfigurasi, logger. |
| `@quoravel/http` | Radix router, request/response, middleware pipeline, error handling. |
| `@quoravel/ui` | Signals, DOM renderer fine-grained, SSR & hydration. |
| `@quoravel/bridge` | Server Actions tipe-aman (RPC) dengan validasi bersama. |
| `@quoravel/orm` | Query builder berparameter, driver SQLite/PostgreSQL, migrasi. |
| `@quoravel/security` | CSRF, sesi, cookie, hashing password, enkripsi, auth guard. |
| `@quoravel/cli` (`quora`) | Scaffold, dev server, build, migrasi. |
| `create-quoravel` | Pembungkus `npx` untuk membuat proyek baru. |

## Pengembangan

Prasyarat: Node.js >= 20 dan pnpm 9.

```bash
pnpm install
pnpm build
pnpm test
pnpm typecheck
```

## Dokumentasi

- [`docs/PRD.md`](docs/PRD.md) — kebutuhan produk.
- [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) — arsitektur sistem.
- [`docs/PROGRESS.md`](docs/PROGRESS.md) — status & roadmap.

## Lisensi

[MIT](LICENSE)
