# default-app (Starter Quoravel)

Aplikasi contoh resmi Quoravel: SSR dengan `@quoravel/ui`, form dengan CSRF, sesi, login, ORM SQLite, dan Server Action lewat `@quoravel/bridge`.

## Menjalankan (di dalam monorepo)

```bash
pnpm install
pnpm build            # build seluruh paket @quoravel/*
pnpm --filter default-app migrate
pnpm --filter default-app dev
```

Buka http://localhost:3000. Pada `APP_ENV=development` atau `test`, akun demo tersedia: `demo@quoravel.dev` / `password`. Akun ini **tidak dibuat pada production**.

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

## Menggunakan PostgreSQL

SQLite digunakan secara default. Untuk PostgreSQL, pasang driver opsional dan isi URL koneksi sebelum menjalankan migrasi maupun server:

```bash
npm install pg
```

```dotenv
DB_CONNECTION=postgres
DB_URL=postgres://user:password@localhost:5432/quoravel
```

`quora migrate` dan `quora dev` membaca konfigurasi database yang sama. `DB_URL` wajib diisi saat memilih PostgreSQL.

## Menyiapkan akun administrator production

Jangan memakai kredensial demo di production. Sebelum menjalankan migrasi pertama, atur rahasia berikut pada environment deployment (jangan commit nilainya):

- `APP_ENV=production`
- `BOOTSTRAP_ADMIN_EMAIL=alamat-admin-anda`
- `BOOTSTRAP_ADMIN_PASSWORD=` kata sandi unik minimal 12 karakter
- `BOOTSTRAP_ADMIN_NAME=` nama administrator (opsional)

Kemudian jalankan `npx quora migrate`. Migrasi membuat akun administrator hanya jika kedua variabel email dan password tersedia. Setelah migrasi berhasil, hapus `BOOTSTRAP_ADMIN_PASSWORD` dari environment deployment. Jika variabel bootstrap tidak diberikan, migrasi production tidak membuat akun demo atau akun dengan password bawaan.

Dashboard dan perubahan Todo memerlukan session dengan user yang benar-benar ada di database. Endpoint RPC Todo juga memeriksa user di server; validasi di browser bukan pengganti autentikasi.

## Memperbarui aplikasi starter yang sudah ada

Hentikan server, perbarui paket Quoravel, lalu jalankan `npx quora migrate` sebelum menyalakan server kembali. Migrasi `0004_hash_session_ids` mengubah kunci session database menjadi digest SHA-256 sambil mempertahankan nilai cookie yang sedang dipakai. Migrasi ini tidak dapat di-rollback; jangan downgrade paket security ke versi yang masih mencari ID session mentah.


## Integrasi AI lokal (QAE)

Starter menyediakan endpoint server-side `POST /api/ai/chat` yang memakai `@quoravel/ai-core` dan adapter `QAEProvider`. Endpoint memerlukan session login, mengikuti rate limit, dan tidak mengirim API key QAE ke browser.

1. Jalankan Ollama dan unduh model lokal, misalnya `ollama pull qwen2.5:7b`.
2. Jalankan QAE dari folder `agent-engine`: `QAE_MODEL=qwen2.5:7b QAE_API_KEY=rahasia-lokal python -m qae_http`.
3. Isi `QAE_BASE_URL`, `QAE_MODEL`, dan `QAE_API_KEY` pada environment server starter.
4. Kirim request JSON `{ "prompt": "Jelaskan arsitektur Quoravel" }` ke `/api/ai/chat` dari UI terautentikasi. Respons sukses berbentuk `{ "ok": true, "data": { "content": "..." } }`.

QAE berjalan sebagai proses Python terpisah; website Quoravel tetap berjalan di Node.js. Endpoint AI tidak mengaktifkan akses publik tanpa autentikasi aplikasi.
