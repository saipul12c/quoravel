# telwincss-app (Starter Quoravel)

Starter frontend yang menghubungkan Quoravel dengan **Telwin CSS 4.3.0**. Stylesheet Telwin tidak disalin ke repo: server membacanya dari paket yang terpasang dan menyajikannya di `/assets/telwin.css`.

## Menjalankan (di dalam monorepo)

```bash
pnpm install
pnpm build
pnpm --filter telwincss-app dev
```

Buka http://localhost:3000.

Telwin dideklarasikan sebagai **optional peer dependency** (`telwincss@4.3.0`) agar instalasi workspace tidak gagal bila paket belum tersedia. Pasang secara eksplisit:

```bash
npm install telwincss@4.3.0
```

## Cara integrasi

1. `telwin.config.ts` menyimpan `version` (`4.3.0`), `entry`, `content`, dan token tema.
2. `app/Support/telwin.ts` me-resolve entry CSS melalui Node module resolution lalu meng-cache isinya.
3. `server.ts` menyajikan CSS pada rute `/assets/telwin.css`.

Jika nama paket atau path distribusi Telwin berbeda, cukup ubah `entry` di `telwin.config.ts` (dan nama peer dependency bila perlu).

## Struktur

```text
telwin.config.ts     # Konfigurasi integrasi Telwin (versi & entry)
app/Support/telwin.ts# Resolver stylesheet + helper class
app/Support/render.ts# Renderer halaman
resources/ui/        # Komponen (memakai kelas Telwin)
resources/styles/    # Lapisan CSS aplikasi
routes/web.ts
server.ts
```
