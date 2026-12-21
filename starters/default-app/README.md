# default-app (Starter Quoravel)

Aplikasi contoh resmi Quoravel: SSR dengan `@quoravel/ui`, form dengan CSRF, sesi, login, ORM SQLite, dan Server Action lewat `@quoravel/bridge`.

## Menjalankan (di dalam monorepo)

```bash
pnpm install
pnpm build            # build seluruh paket @quoravel/*
pnpm --filter default-app migrate
pnpm --filter default-app dev
```

Buka http://localhost:3000. Akun demo: `demo@quoravel.dev` / `password`.

## Menjalankan (proyek hasil scaffold)

```bash
npx create-quoravel@beta my-app
cd my-app
npm install
npx quora migrate
npx quora dev
```

## Struktur

```text
app/
  Actions/        # Server Actions (bridge) + skema bersama
  Http/Middleware/# Middleware kustom (static files)
  Models/         # Repository/model data
  Providers/      # Service provider aplikasi
  Support/        # Helper (auth, csrf, hash, page renderer)
database/migrations/ # Migrasi up/down
resources/
  ui/             # Komponen, layout, halaman (signals)
  styles/         # CSS global
routes/web.ts     # Definisi rute dan middleware
config/           # Konfigurasi aplikasi
server.ts         # Bootstrap HTTP (dev/build/start)
client.ts         # Entry hydration island
quoravel.config.ts# Konfigurasi CLI (entry, database, migrasi)
```

## Skrip

| Skrip | Fungsi |
| :--- | :--- |
| `quora dev` | Dev server dengan reload otomatis. |
| `quora build` | Artefak produksi `dist/server` + `dist/client`. |
| `quora migrate` | Jalankan migrasi. |
| `quora migrate:rollback` | Batalkan batch migrasi terakhir. |
