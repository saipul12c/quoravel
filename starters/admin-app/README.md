# admin-app (Starter Quoravel)

Dashboard admin full-stack: login berbasis sesi + CSRF, manajemen pengguna dengan role `admin`/`member`, proteksi rute, dan SSR `@quoravel/ui`.

## Menjalankan (di dalam monorepo)

```bash
pnpm install
pnpm build
pnpm --filter admin-app migrate
pnpm --filter admin-app dev
```

Buka http://localhost:3000. Akun demo (development/test):

| Email | Password | Role |
| :--- | :--- | :--- |
| `admin@quoravel.dev` | `password` | admin |
| `member@quoravel.dev` | `password` | member |

Akun demo tidak dibuat pada production. Isi `BOOTSTRAP_ADMIN_EMAIL` dengan email valid dan `BOOTSTRAP_ADMIN_PASSWORD` minimal 12 karakter sebelum migrasi pertama di production. Migrasi production akan gagal dengan pesan konfigurasi yang jelas jika salah satu tidak tersedia; akun administrator awal tidak boleh terlewat.

## Fitur

- Login/logout dengan rotasi sesi dan rate limit.
- Middleware `requireUser` dan `requireAdmin`.
- CRUD pengguna (buat, hapus) dengan perlindungan akun sendiri dan admin terakhir.
- Flash message status/error.
- Sesi database otomatis di production (`SESSION_DRIVER=database`).

## Struktur

```text
app/Support/app.ts   # CSRF, hasher, auth guard, middleware, renderer
config/index.ts      # Konfigurasi app, database, security
database/migrations/ # Skema users + sessions & seed
resources/ui/        # Layout, halaman login/dashboard/users
routes/web.ts        # Rute web
server.ts            # Bootstrap HTTP + sesi + CSRF
```
