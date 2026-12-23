# auth-app (Starter Quoravel)

Starter sistem autentikasi full-stack: registrasi, login, profil akun, dan perubahan password dengan sesi + CSRF.

## Menjalankan (di dalam monorepo)

```bash
pnpm install
pnpm build
pnpm --filter auth-app migrate
pnpm --filter auth-app dev
```

Buka http://localhost:3000, lalu daftar akun baru melalui `/register`.

## Alur

| Rute | Keterangan |
| :--- | :--- |
| `GET/POST /login` | Masuk (rate limited). |
| `GET/POST /register` | Daftar akun baru (rate limited). |
| `GET /account` | Profil (butuh login). |
| `POST /account` | Ubah nama/email. |
| `POST /account/password` | Ubah password (verifikasi password lama). |
| `POST /logout` | Keluar. |

Password di-hash Argon2id (fallback scrypt). Login merotasi sesi dan memverifikasi hash dengan kebijakan rehash otomatis.

## Struktur

```text
app/Support/app.ts   # CSRF, hasher, auth guard, middleware, renderer
config/index.ts      # Konfigurasi app, database, security
database/migrations/ # users + sessions
resources/ui/        # Layout dan halaman login/register/account
routes/web.ts
server.ts
```

## Production

Isi `APP_KEY`, gunakan `SESSION_DRIVER=database`, dan set `APP_ENV=production` sebelum migrasi/pertama kali jalan.
