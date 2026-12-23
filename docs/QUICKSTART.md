# Quickstart

> Quickstart ini diperbarui untuk source repository **0.2.0-beta.3**. Versi ini masih disiapkan dan belum dipublikasikan ke npm; beta.2 adalah versi terbaru yang sudah terbit. Setelah beta.3 dipublikasikan, perintah `@beta` akan mengarah ke versi tersebut. Quoravel masih beta dan API dapat berubah. Lihat [Panduan Rilis](RELEASE.md).

> **Catatan registry:** `0.2.0-beta.3` belum dipublikasikan. Sampai rilis tersebut selesai, npm dist-tag `beta` masih menunjuk ke `0.2.0-beta.2` yang memiliki known issue pada instalasi scaffold. Jangan menganggap perintah `@beta` sudah mengambil beta.3 sebelum verifikasi registry.

Panduan memulai Quoravel `0.2.0-beta.3` (source repository).

## Prasyarat

- Node.js >= 20 (LTS)
- pnpm 9 (pengembangan workspace) atau npm untuk proyek hasil scaffold

## Membuat proyek baru

```bash
npx create-quoravel@beta my-app
cd my-app
npm install
npx quora migrate
npx quora dev
```

Buka `http://localhost:3000`. Akun demo starter: `demo@quoravel.dev` / `password`.

## Varian starter

Selain aplikasi full-stack di atas, tersedia paket `create-quoravel-*` (daftar lengkap di [`PACKAGES.md`](PACKAGES.md)):

```bash
npx create-quoravel-frontend@beta my-frontend   # frontend saja
npx create-quoravel-backend@beta my-api         # backend saja
npx create-quoravel-admin@beta my-admin         # dashboard admin
npx create-quoravel-auth@beta my-auth           # sistem autentikasi
npx create-quoravel-api@beta my-rest            # REST API + token
npx create-quoravel-saas@beta my-saas           # SaaS (tim & billing)
npx create-quoravel-ecommerce@beta my-shop      # toko online
npx create-quoravel-blog@beta my-blog           # blog
npx create-quoravel-telwincss@beta my-ui        # frontend + Telwin CSS 4.3.0
npx create-quoravel-cli@beta                    # pasang CLI quora ke proyek yang ada
```

Perintah `create-quoravel-*` menerima opsi `--install` untuk langsung menjalankan `npm install`.

## Mengenal struktur proyek

```text
my-app/
├── app/                  # Actions, Models, Middleware, Providers, Support
├── database/migrations/  # Migrasi skema (up/down)
├── resources/
│   ├── ui/               # Komponen, layout, halaman (signals)
│   └── styles/           # CSS global
├── routes/web.ts         # Definisi rute
├── config/               # app.ts, database.ts, security.ts
├── server.ts             # Bootstrap HTTP
├── client.ts             # Entry hydration
├── quoravel.config.ts    # Konfigurasi CLI
└── .env                  # Rahasia lokal (jangan di-commit)
```

## Rute pertama

```ts
// routes/web.ts
router.get('/halo/:nama', (ctx) =>
  ctx.json({ pesan: `Halo, ${ctx.param('nama')}!` }),
);
```

## Komponen reaktif pertama

```ts
// resources/ui/components/Counter.ts
import { computed, defineComponent, h, signal } from '@quoravel/ui';

export const Counter = defineComponent({
  setup() {
    const count = signal(0);
    const double = computed(() => count.value * 2);
    return () =>
      h('button', { onClick: () => count.value++ }, () => `${count.value} (ganda ${double.value})`);
  },
});
```

Render di server dengan `renderToString`, lalu `hydrate` di klien:

```ts
import { hydrate } from '@quoravel/ui';
hydrate(h(Counter, {}), document.querySelector('[data-island="counter"]')!);
```

## Server action pertama

```ts
// app/Actions/todo.ts
import { defineAction, v } from '@quoravel/bridge';

export const createTodo = defineAction({
  name: 'createTodo',
  file: 'app/Actions/todo.ts',
  input: v.object({ title: v.string({ min: 1, max: 200 }) }),
  handler: async ({ title }, ctx) => ({ id: 1, title }),
});
```

Client memanggilnya melalui `createRpcClient` dengan manifest yang dibangun dari hash identitas action yang sama.

## Perintah CLI

| Perintah | Fungsi |
| :--- | :--- |
| `quora new <app>` | Scaffold proyek dari starter (`--install` untuk memasang dependensi). |
| `quora dev` | Dev server dengan reload (`--port 3000`). |
| `quora build` | Build produksi `dist/server` + `dist/client`, cek anggaran UI 12 KB gzip. |
| `quora migrate` | Jalankan migrasi database. |
| `quora migrate:rollback` | Batalkan batch migrasi terakhir. |
| `quora --version` / `quora --help` | Versi & bantuan. |

## Produksi

```bash
npx quora build
APP_ENV=production APP_KEY=<32-byte-key> node dist/server/server.js
```

Jalankan di belakang reverse proxy TLS (Nginx/Caddy), gunakan PostgreSQL untuk multi-instance, dan `SESSION_DRIVER=database` agar sesi tidak hilang saat restart.
