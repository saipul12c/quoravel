# backend-app (Starter Quoravel)

Starter khusus backend: API JSON dengan `@quoravel/http`, repository `@quoravel/orm`, dan migrasi database. Tanpa bundel frontend.

## Menjalankan (di dalam monorepo)

```bash
pnpm install
pnpm build
pnpm --filter backend-app migrate
pnpm --filter backend-app dev
```

## Endpoint

| Metode | Path | Keterangan |
| :--- | :--- | :--- |
| `GET` | `/api/health` | Status layanan. |
| `GET` | `/api/posts` | Daftar post. |
| `GET` | `/api/posts/:id` | Detail post. |
| `POST` | `/api/posts` | Buat post (`{ "title": "...", "body": "..." }`). |
| `DELETE` | `/api/posts/:id` | Hapus post. |

Contoh:

```bash
curl -X POST http://localhost:3000/api/posts -H "content-type: application/json" -d "{\"title\":\"Halo\",\"body\":\"Dari starter backend\"}"
```

## Struktur

```text
app/
  Models/         # Repository data
  Providers/      # Service provider
config/           # Konfigurasi aplikasi & database
database/migrations/
routes/web.ts     # Definisi endpoint
server.ts         # Bootstrap HTTP + database
quoravel.config.ts
```
