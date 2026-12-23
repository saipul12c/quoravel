# Katalog Paket Quoravel

**Versi:** `0.2.0-beta.3` (lockstep, disiapkan di repository)
**Status:** Seluruh paket masih beta dan belum dipublikasikan pada versi ini.

Setiap paket `@quoravel/*` berada di `packages/<nama>`, dibangun dengan `tsup` menjadi ESM + deklarasi tipe, dan mengikuti aturan dependensi pada [`ARCHITECTURE.md`](ARCHITECTURE.md) §2.1: `@quoravel/contracts` adalah *leaf package*, `@quoravel/ui` wajib isomorphic, dan grafik dependensi harus asiklik.

## Fondasi framework

| Paket | Tanggung jawab |
| :--- | :--- |
| `@quoravel/core` | Fondasi framework: container IoC, konfigurasi, env, logger, error inti. |
| `@quoravel/kernel` | Pengelolaan lifecycle aplikasi: bootstrap provider, hook fase, terminasi. |
| `@quoravel/container` | Dependency injection: token bertipe, `injectable()`, binding kondisional, lazy resolve. |
| `@quoravel/config` | Konfigurasi aplikasi: deep merge berlapis, akses dot-path, jembatan ke `ConfigRepository`. |
| `@quoravel/events` | Event system: listener berprioritas, wildcard, `once`, emisi aman. |
| `@quoravel/hooks` | Lifecycle hooks: action dan filter dengan prioritas serta fungsi unhook. |

## Backend

| Paket | Tanggung jawab |
| :--- | :--- |
| `@quoravel/http` | HTTP engine: radix router, request/response, middleware pipeline, static files, kernel, graceful shutdown. |
| `@quoravel/router` | Routing: DSL `defineRoutes()` dan registrasi resource RESTful. |
| `@quoravel/middleware` | Middleware: komposisi onion, kondisi `when`/`only`/`except`, grup bernama. |
| `@quoravel/api` | Pengembangan API: envelope JSON, pagination, resource, error envelope, bearer token. |
| `@quoravel/database` | Abstraksi database: `DatabaseManager`, registrasi driver, transaksi, penutupan koneksi. |
| `@quoravel/orm` | ORM: query builder berparameter, driver SQLite/PostgreSQL, model, migrasi. |
| `@quoravel/auth` | Autentikasi: `Guard`, `TokenGuard`, `AuthManager`, helper payload token. |
| `@quoravel/authorization` | Role dan permission: policy, gate, wildcard, `authorize()`. |
| `@quoravel/validation` | Validasi data: skema composable, inferensi tipe, error per field. |
| `@quoravel/security` | CSRF, sesi, cookie, hashing password, enkripsi, rate limit, header keamanan. |
| `@quoravel/bridge` | Server Actions tipe-aman (RPC) dengan validasi bersama klien/server. |

## Frontend

| Paket | Tanggung jawab |
| :--- | :--- |
| `@quoravel/ui` | Komponen UI: signals, renderer fine-grained, SSR, hydration. |
| `@quoravel/forms` | Form management: state reaktif, validasi skema, error field, binding input. |
| `@quoravel/client` | HTTP client: fetch bertipe, interceptor, timeout, query serialization. |
| `@quoravel/state` | State management: store berbasis signal, selector, watcher, persistensi. |
| `@quoravel/router-client` | Frontend routing: matching pola, guard navigasi, history browser/memori. |

## Tooling & operasional

| Paket | Tanggung jawab |
| :--- | :--- |
| `@quoravel/cli` | CLI utama (`quora`): scaffold, dev server, build, migrasi. |
| `@quoravel/testing` | Testing utilities: konteks HTTP palsu, sesi in-memory, assertion respons. |
| `@quoravel/logger` | Logging: channel, konteks child, redaksi rahasia, sink console/JSON/memori. |
| `@quoravel/cache` | Caching: TTL, `remember()`, prefix key, store pluggable. |
| `@quoravel/queue` | Job queue: handler bernama, retry, delayed job, driver pluggable. |
| `@quoravel/realtime` | WebSocket dan realtime: channel, presence, adapter socket tanpa dependensi. |
| `@quoravel/contracts` | Kontrak antarmuka dan tipe lintas paket (leaf). |

## Starter (`create-*`)

Setiap starter tinggal di `starters/<nama>` dan disalin ke `packages/create-*/template` oleh `scripts/sync-template.mjs` saat `prepack`.

| Paket npm | Starter sumber | Menghasilkan |
| :--- | :--- | :--- |
| `create-quoravel` | `default-app` | Aplikasi full-stack (backend + frontend). |
| `create-quoravel-cli` | — | Installer `@quoravel/cli` ke proyek yang ada. |
| `create-quoravel-frontend` | `frontend-app` | Frontend saja (SSR + hydration island). |
| `create-quoravel-backend` | `backend-app` | Backend saja (API JSON + ORM). |
| `create-quoravel-admin` | `admin-app` | Dashboard admin dengan role. |
| `create-quoravel-auth` | `auth-app` | Registrasi, login, akun, ubah password. |
| `create-quoravel-api` | `api-app` | REST API + bearer token. |
| `create-quoravel-saas` | `saas-app` | SaaS: tim, anggota, billing. |
| `create-quoravel-ecommerce` | `ecommerce-app` | Toko online full stack. |
| `create-quoravel-blog` | `blog-app` | Blog publik + editor admin. |
| `create-quoravel-telwincss` | `telwincss-app` | Frontend terhubung Telwin CSS 4.3.0. |

## Katalog ekstensi

Paket tambahan (99 paket framework + 100 preset `create-quoravel-*`) didokumentasikan di [`PACKAGES-EXTENDED.md`](PACKAGES-EXTENDED.md).

## Catatan rilis

- Versi seluruh paket dan starter dikunci seragam (`pnpm check:versions`).
- `.changeset/config.json` mencantumkan paket yang dirilis lockstep.
- Urutan publikasi berada di `.github/workflows/publish-beta.yml` mengikuti grafik dependensi.
- `pnpm-lock.yaml` harus diperbarui dengan `pnpm install` setelah penambahan paket.
