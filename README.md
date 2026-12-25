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

Fondasi:

| Paket | Peran |
| :--- | :--- |
| `@quoravel/contracts` | Kontrak antarmuka & tipe dasar lintas paket. |
| `@quoravel/core` | Fondasi framework: container, konfigurasi, logger, error inti. |
| `@quoravel/kernel` | Pengelolaan lifecycle aplikasi (register → boot → terminate). |
| `@quoravel/container` | Helper dependency injection. |
| `@quoravel/config` | Konfigurasi aplikasi berlapis. |
| `@quoravel/events` | Event dispatcher. |
| `@quoravel/hooks` | Lifecycle hooks (action & filter). |

Backend:

| Paket | Peran |
| :--- | :--- |
| `@quoravel/http` | HTTP engine: radix router, request/response, kernel. |
| `@quoravel/router` | DSL routing & resource RESTful. |
| `@quoravel/middleware` | Komposisi middleware. |
| `@quoravel/api` | Helper pengembangan API REST. |
| `@quoravel/database` | Abstraksi & manajemen koneksi database. |
| `@quoravel/orm` | Query builder berparameter, driver SQLite/PostgreSQL, migrasi. |
| `@quoravel/auth` | Guard autentikasi. |
| `@quoravel/authorization` | Role, permission, policy, gate. |
| `@quoravel/validation` | Validasi data berbasis skema. |
| `@quoravel/security` | CSRF, sesi, cookie, hashing password, enkripsi. |
| `@quoravel/bridge` | Server Actions tipe-aman (RPC) dengan validasi bersama. |

Frontend:

| Paket | Peran |
| :--- | :--- |
| `@quoravel/ui` | Signals, DOM renderer fine-grained, SSR & hydration. |
| `@quoravel/forms` | Manajemen form reaktif. |
| `@quoravel/client` | HTTP client. |
| `@quoravel/state` | State management berbasis signals. |
| `@quoravel/router-client` | Routing frontend. |

Tooling & operasional:

| Paket | Peran |
| :--- | :--- |
| `@quoravel/cli` (`quora`) | Scaffold, dev server, build, migrasi. |
| `@quoravel/testing` | Utilitas pengujian. |
| `@quoravel/logger` | Logging terstruktur. |
| `@quoravel/cache` | Caching. |
| `@quoravel/queue` | Job queue. |
| `@quoravel/realtime` | WebSocket & realtime. |

Starter (`create-*`):

| Paket | Menghasilkan |
| :--- | :--- |
| `create-quoravel` | Aplikasi full-stack lengkap. |
| `create-quoravel-cli` | Installer CLI `quora`. |
| `create-quoravel-frontend` | Frontend saja. |
| `create-quoravel-backend` | Backend saja. |
| `create-quoravel-admin` | Dashboard admin. |
| `create-quoravel-auth` | Sistem autentikasi. |
| `create-quoravel-api` | REST API. |
| `create-quoravel-saas` | SaaS starter. |
| `create-quoravel-ecommerce` | Website e-commerce full stack. |
| `create-quoravel-blog` | Website blog. |
| `create-quoravel-telwincss` | Frontend dengan Telwin CSS 4.3.0. |

Daftar lengkap beserta tanggung jawab tiap paket ada di [`docs/PACKAGES.md`](docs/PACKAGES.md); katalog ekstensi (99 paket framework + 100 preset `create-quoravel-*` tambahan) ada di [`docs/PACKAGES-EXTENDED.md`](docs/PACKAGES-EXTENDED.md).

## Pengembangan

Prasyarat: Node.js >= 20 dan pnpm 9.

```bash
pnpm install
pnpm build
pnpm test
pnpm typecheck
```

## Dokumentasi

- [`docs/PACKAGES.md`](docs/PACKAGES.md) — katalog seluruh paket dan starter.
- [`docs/PACKAGES-EXTENDED.md`](docs/PACKAGES-EXTENDED.md) — katalog 199 paket ekstensi.
- [`docs/INTEGRATION.md`](docs/INTEGRATION.md) — cara mengombinasikan paket, preset, dan starter.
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

## Kompatibilitas modul

Paket runtime Quoravel dipublikasikan sebagai modul **ESM** dan menargetkan Node.js 20+. Audit 128 paket menemukan 129 entrypoint: 120 entrypoint ESM-only dan 9 entrypoint yang secara eksplisit memakai kondisi `module-sync`. Sembilan entrypoint tersebut memanfaatkan native `require(esm)` pada Node.js 20.19+ dan 22.12+; ini tetap kode ESM, bukan artefak build CommonJS terpisah. Entry point lain harus digunakan melalui `import` atau dynamic import dari CommonJS (`await import('...')`). Contohnya, `require('@quoravel/core')` tidak didukung. Tidak ada klaim kompatibilitas CommonJS menyeluruh atau dual-package.