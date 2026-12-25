# backend-app (Starter Quoravel)

Starter khusus backend: API JSON dengan `@quoravel/http`, repository `@quoravel/orm`, migrasi database, security headers, pembatasan body, rate limit, dan bearer-token untuk endpoint mutasi. Tanpa bundel frontend.

## Menjalankan (di dalam monorepo)

```bash
pnpm install
pnpm build
pnpm --filter backend-app migrate
pnpm --filter backend-app dev
```

## Keamanan endpoint

- Endpoint baca (`GET`) dan health bersifat publik.
- Endpoint mutasi (`POST`, `DELETE`) dibatasi rate limit.
- Di development/test, mutasi boleh tanpa token agar mudah dicoba.
- Di production, `API_WRITE_TOKEN` wajib diisi. Server akan menolak startup bila kosong.
- Kirim token sebagai `Authorization: Bearer <API_WRITE_TOKEN>`. Simpan token di secret manager, jangan commit ke repository.

Buat token acak, misalnya:

```bash
openssl rand -hex 32
```

## Endpoint

| Metode | Path | Keterangan |
| :--- | :--- | :--- |
| `GET` | `/api/health` | Status layanan. |
| `GET` | `/api/posts` | Daftar post. |
| `GET` | `/api/posts/:id` | Detail post. |
| `POST` | `/api/posts` | Buat post (bearer token di production). |
| `DELETE` | `/api/posts/:id` | Hapus post (bearer token di production). |

Contoh development:

```bash
curl -X POST http://localhost:3000/api/posts \
  -H "content-type: application/json" \
  -d "{\\"title\\":\\"Halo\\",\\"body\\":\\"Dari starter backend\\"}"
```

Contoh production tambahkan header:

```bash
-H "authorization: Bearer $API_WRITE_TOKEN"
```

## Struktur

```text
app/
  Models/         # Repository data
  Providers/      # Service provider
config/           # Konfigurasi aplikasi & database
database/migrations/
routes/web.ts     # Definisi endpoint + bearer-token guard
server.ts         # Bootstrap HTTP + database + security middleware
quoravel.config.ts
```
