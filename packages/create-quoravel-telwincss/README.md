# create-quoravel-telwincss

Membuat proyek frontend Quoravel yang terhubung dengan **Telwin CSS 4.3.0**. Stylesheet Telwin dilayani langsung dari paket yang terpasang melalui `/assets/telwin.css`.

## Instalasi

```bash
npm install create-quoravel-telwincss@beta
```

## Contoh

```bash
npx create-quoravel-telwincss@beta my-app
cd my-app
npm install
npx quora dev
```

Telwin dideklarasikan sebagai optional peer dependency (`telwincss@4.3.0`). Pasang dengan `npm install telwincss@4.3.0`; jika nama paket/path distribusi berbeda, ubah `entry` di `telwin.config.ts`.

Starter sumber: `starters/telwincss-app`.

## Dokumentasi

- [README ekosistem](https://github.com/saipul12c/quoravel#readme)
- [Dokumentasi & arsitektur](https://github.com/saipul12c/quoravel/tree/main/docs)

## Lisensi

MIT
