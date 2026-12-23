# @quoravel/pdf

Pembuatan PDF untuk Quoravel tanpa dependensi: halaman berukuran tertentu dengan teks berposisi, diserialisasi menjadi byte siap simpan atau unduh.

## Instalasi

```bash
npm install @quoravel/pdf@beta
```

## Contoh

```ts
import { A4, PdfDocument } from '@quoravel/pdf';

const pdf = new PdfDocument(A4, 'Laporan Bulanan');

pdf.text('Laporan Bulanan', 72, 780, { size: 20, font: 'Helvetica-Bold' });
pdf.text('Total transaksi: 128', 72, 740);
pdf.addPage().text('Halaman kedua', 72, 780);

const bytes = pdf.toBytes();
const blob = pdf.toBlob();
console.log(pdf.pageCount, bytes.byteLength, blob.type);
```

- `PdfDocument` memulai dengan satu halaman; `addPage` menambah halaman baru.
- `text` menempatkan teks pada koordinat `x`/`y` (poin, dari kiri bawah) dengan opsi `size` dan `font`.
- `toBytes` menghasilkan `Uint8Array` PDF lengkap dengan tabel xref; `toBlob` membungkusnya sebagai `application/pdf`.
- Font standar PDF memakai encoding WinAnsi, jadi gunakan teks Latin-1 untuk hasil terbaik.

## Dokumentasi

- [README ekosistem](https://github.com/saipul12c/quoravel#readme)
- [Dokumentasi & arsitektur](https://github.com/saipul12c/quoravel/tree/main/docs)

## Lisensi

MIT
