# api-app (Starter Quoravel)

Starter REST API: resource CRUD, pagination envelope, validasi skema, dan autentikasi bearer token. Memakai `@quoravel/api`, `@quoravel/validation`, dan `@quoravel/auth`.

## Menjalankan (di dalam monorepo)

```bash
pnpm install
pnpm build
pnpm --filter api-app migrate
pnpm --filter api-app dev
```

## Endpoint

| Metode | Path | Auth | Keterangan |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/posts` | — | Daftar post (`?page=1&per_page=10`). |
| `GET` | `/api/posts/:id` | — | Detail post. |
| `POST` | `/api/posts` | Bearer | Buat post. |
| `PUT/PATCH` | `/api/posts/:id` | Bearer | Ubah post. |
| `DELETE` | `/api/posts/:id` | Bearer | Hapus post. |

Token demo (development/test): `demo-token`.

```bash
curl http://localhost:3000/api/posts
curl -X POST http://localhost:3000/api/posts \
  -H "authorization: Bearer demo-token" \
  -H "content-type: application/json" \
  -d "{\"title\":\"Halo API\",\"body\":\"Dibuat lewat curl\"}"
```

Token disimpan sebagai hash SHA-256 di tabel `api_tokens`; token mentah hanya ditampilkan sekali saat dibuat. Di production, setelah migrasi database, buat token dari terminal server tepercaya:

```bash
npm run token:create -- --name deploy-service --user-id 1
# Opsional: atur masa berlaku (default 90 hari, maksimum 3650 hari)
npm run token:create -- --name deploy-service --user-id 1 --expires-in-days 30
```

Salin nilai `TOKEN=...` ke secret manager pemanggil API. Jangan memasukkan token ke Git, file log, atau source code. Perintah menerima ID subjek positif yang disimpan sebagai `sub` pada payload autentikasi; starter API tidak menyediakan tabel akun pengguna sendiri. Token mentah tidak pernah disimpan ke database. Setiap token memiliki masa berlaku default 90 hari; gunakan `--expires-in-days` (1–3650) untuk mengubahnya. Token kedaluwarsa ditolak oleh middleware bearer.

## Struktur

```text
app/
  Http/Controllers/  # Handler resource
  Models/            # Repository data
  Providers/         # Binding container
  Support/auth.ts    # Middleware bearer token
config/
database/migrations/
routes/api.ts
server.ts
```
