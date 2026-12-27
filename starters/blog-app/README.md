# blog-app (Starter Quoravel)

Blog full-stack: halaman publik (daftar & detail post) plus area admin untuk membuat, mengedit, menerbitkan, dan menghapus post.

## Provisioning production

Sebelum migrasi pertama di production, atur `BOOTSTRAP_ADMIN_EMAIL` dan `BOOTSTRAP_ADMIN_PASSWORD` (minimal 12 karakter); `BOOTSTRAP_ADMIN_NAME` opsional. Migrasi akan gagal dengan pesan konfigurasi yang jelas jika email/password tidak valid. Password disimpan dalam bentuk hash. Seed akun demo hanya dibuat di development/test.

## Menjalankan (di dalam monorepo)

```bash
pnpm install
pnpm build
pnpm --filter blog-app migrate
pnpm --filter blog-app dev
```

Buka http://localhost:3000. Login admin (development): `admin@quoravel.dev` / `password`.

## Rute

| Rute | Akses |
| :--- | :--- |
| `GET /` | Publik — post terbit. |
| `GET /posts/:slug` | Publik — detail (draf hanya untuk user login). |
| `GET/POST /login` | Tamu. |
| `POST /logout` | Login. |
| `GET /admin` | Login — kelola post. |
| `GET /admin/posts/new` | Login — editor post baru. |
| `GET /admin/posts/:id/edit` | Login — editor. |
| `POST /admin/posts` | Login — simpan post baru. |
| `POST /admin/posts/:id` | Login — update. |
| `POST /admin/posts/:id/delete` | Login — hapus. |

## Struktur

```text
app/Support/app.ts   # CSRF, hasher, auth guard, renderer, slugify
config/index.ts
database/migrations/ # users, posts, sessions + seed
resources/ui/        # Layout, halaman publik, login, admin, editor
routes/web.ts
server.ts
```
