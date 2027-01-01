# create-quoravel-helpdesk

Membuat proyek Quoravel berbasis template `default-app` dengan metadata preset **helpdesk**. Generator saat ini belum menghasilkan sistem tiket, antrean agen, atau basis pengetahuan yang siap digunakan.

## Instalasi

```bash
npm install create-quoravel-helpdesk@beta
```

## Contoh

```bash
npx create-quoravel-helpdesk@beta my-helpdesk
cd my-helpdesk
npm install
npx quora migrate
npx quora dev
```

Scaffold menggunakan template full-stack generik dari paket `create-quoravel` dan menyimpan metadata preset di `quoravel.preset.json`. Metadata fitur adalah arah/preset domain, bukan bukti bahwa workflow helpdesk sudah tersedia.

## Status implementasi

Belum tersedia sebagai workflow domain khusus:
- siklus hidup tiket dan status;
- assignment serta antrean agen;
- prioritas, komentar, dan riwayat audit;
- knowledge base dan pencarian artikel.

Gunakan template ini sebagai fondasi aplikasi Quoravel, bukan sebagai produk helpdesk siap produksi. Starter helpdesk khusus direncanakan terpisah dan akan memakai generator ini setelah domain workflow serta quality gates tersedia.

## Dokumentasi

- [README ekosistem](https://github.com/saipul12c/quoravel#readme)
- [Dokumentasi & arsitektur](https://github.com/saipul12c/quoravel/tree/main/docs)

## Lisensi

MIT
