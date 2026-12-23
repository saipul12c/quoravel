# telwincss-app (Starter Quoravel)

Starter frontend Quoravel yang dapat menggunakan **Tailwind CSS 4.3.0**. Stylesheet dibaca dari paket Tailwind yang terpasang dan disajikan di /assets/tailwind.css.

## Menjalankan (di dalam monorepo)

```bash
pnpm install
pnpm build
pnpm --filter telwincss-app dev
```

Buka http://localhost:3000.

Tailwind CSS dideklarasikan sebagai optional peer dependency agar starter tetap dapat dipasang tanpa integrasi CSS. Untuk mengaktifkan stylesheet, pasang versi yang dipin:

```bash
npm install tailwindcss@4.3.0
```

## Cara integrasi

1. telwin.config.ts menyimpan versi 4.3.0, entry paket Tailwind, content, dan token tema.
2. app/Support/telwin.ts me-resolve entry CSS melalui Node module resolution lalu meng-cache isinya.
3. server.ts menyajikan CSS pada rute /assets/tailwind.css.

Jika path distribusi Tailwind berubah, ubah entry di telwin.config.ts.

## Struktur

```text
telwin.config.ts       # Konfigurasi integrasi Tailwind
app/Support/telwin.ts  # Resolver stylesheet + helper class
app/Support/render.ts  # Renderer halaman
resources/ui/          # Komponen (memakai utility classes)
resources/styles/      # Lapisan CSS aplikasi
routes/web.ts
server.ts
```
