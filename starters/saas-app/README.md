# saas-app (Starter Quoravel)

Starter SaaS full-stack: landing + pricing, autentikasi, tim dengan anggota dan peran, serta halaman billing (paket disimpan di database, siap dihubungkan ke gateway pembayaran).

## Provisioning production

Sebelum migrasi pertama di production, atur `BOOTSTRAP_ADMIN_EMAIL` dan `BOOTSTRAP_ADMIN_PASSWORD` (minimal 12 karakter); `BOOTSTRAP_ADMIN_NAME` opsional. Migrasi akan gagal dengan pesan konfigurasi yang jelas jika email/password tidak valid. Password disimpan dalam bentuk hash. Seed akun demo hanya dibuat di development/test.

## Menjalankan (di dalam monorepo)

```bash
pnpm install
pnpm build
pnpm --filter saas-app migrate
pnpm --filter saas-app dev
```

Buka http://localhost:3000. Akun demo (development): `owner@quoravel.dev` / `password` (owner tim Acme Studio) dan `member@quoravel.dev` / `password`.

## Alur

| Rute | Akses |
| :--- | :--- |
| `GET /` | Landing + pricing. |
| `GET/POST /login`, `POST /logout` | Autentikasi. |
| `GET /dashboard` | Tim milik pengguna + form buat tim. |
| `POST /teams` | Membuat tim (pembuat menjadi owner). |
| `GET /teams/:teamId` | Detail tim (anggota, paket) — anggota saja. |
| `GET /billing` | Daftar tim & paket. |
| `POST /billing/:teamId/plan` | Ubah paket (`free`, `pro`, `enterprise`) — owner saja. |

Middleware `requireTeamMember` memeriksa keanggotaan nyata di database, bukan sekadar ID di URL.

## Struktur

```text
app/Support/app.ts   # CSRF, hasher, auth guard, middleware tim, renderer
config/index.ts
database/migrations/ # users, teams, team_members, sessions + seed
resources/ui/        # Layout + halaman landing/login/dashboard/team/billing
routes/web.ts
server.ts
```
