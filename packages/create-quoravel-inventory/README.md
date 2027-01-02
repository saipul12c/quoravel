# create-quoravel-inventory

Membuat proyek Quoravel berbasis template `default-app` dengan metadata preset **inventory**. Generator saat ini belum menghasilkan sistem katalog barang, mutasi stok, atau peringatan stok minimum yang siap digunakan.

## Instalasi

```bash
npm install create-quoravel-inventory@beta
```

## Contoh

```bash
npx create-quoravel-inventory@beta my-inventory
cd my-inventory
npm install
npx quora migrate
npx quora dev
```

Scaffold menggunakan template full-stack generik dari paket `create-quoravel` dan menyimpan metadata preset di `quoravel.preset.json`. Server, database, sesi, dan UI berasal dari template generik; fitur inventaris dalam metadata bukan workflow domain yang sudah diimplementasikan.

## Status implementasi

Belum tersedia sebagai workflow domain khusus:
- katalog produk/SKU dan satuan;
- penerimaan, pengeluaran, serta penyesuaian stok;
- saldo stok per gudang/lokasi;
- batas minimum dan peringatan stok.

Gunakan sebagai fondasi aplikasi Quoravel, bukan sebagai sistem inventaris siap produksi. Starter inventaris khusus perlu menambahkan model domain, transaksi stok, validasi, otorisasi, dan generated-project smoke sebelum klaim fitur diperbarui.

## Dokumentasi

- [README ekosistem](https://github.com/saipul12c/quoravel#readme)
- [Dokumentasi & arsitektur](https://github.com/saipul12c/quoravel/tree/main/docs)

## Lisensi

MIT
