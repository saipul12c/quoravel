# Quoravel

> **Versi repository: 0.2.0-beta.3 — Public Beta (disiapkan, belum dipublikasikan).** Beta.2 sudah terbit di npm; beta.3 memuat perbaikan scaffold dan manifest paket. Seluruh paket tetap beta, bukan stable. Lihat [panduan rilis](docs/RELEASE.md) untuk status versi dan verifikasi registry.

> **Catatan registry:** `0.2.0-beta.3` belum dipublikasikan. Sampai rilis tersebut selesai, npm dist-tag `beta` masih menunjuk ke `0.2.0-beta.2` yang memiliki known issue pada instalasi scaffold. Jangan menganggap perintah `@beta` sudah mengambil beta.3 sebelum verifikasi registry.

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

- [`docs/QUICKSTART.md`](docs/QUICKSTART.md) — panduan memulai aplikasi.
- [`docs/API.md`](docs/API.md) — ringkasan API publik.
- [`docs/PRD.md`](docs/PRD.md) — kebutuhan produk.
- [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) — arsitektur sistem.
- [`docs/MIGRATION.md`](docs/MIGRATION.md) — migrasi database dan upgrade versi.
- [`docs/PROGRESS.md`](docs/PROGRESS.md) — status & roadmap.
- [`docs/RELEASE.md`](docs/RELEASE.md) — versi, prosedur beta release, dan verifikasi npm registry.
- [`docs/ECOSYSTEM-VALIDATION.md`](docs/ECOSYSTEM-VALIDATION.md) — checklist validasi rilis.

## Lisensi

[MIT](LICENSE)
