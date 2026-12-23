# @quoravel/documents

Pemrosesan dokumen untuk Quoravel: struktur dokumen berbasis blok (heading, paragraf, list, kode, kutipan) dengan renderer teks biasa dan Markdown.

## Instalasi

```bash
npm install @quoravel/documents@beta
```

## Contoh

```ts
import { createDocument } from '@quoravel/documents';

const doc = createDocument({ title: 'Panduan Rilis' })
  .heading('Persiapan', 2)
  .paragraph('Pastikan semua paket lolos pemeriksaan tipe.')
  .list(['Perbarui versi', 'Jalankan build', 'Publikasikan'], true)
  .code("import { Document } from '@quoravel/documents';", 'ts')
  .quote('Rilis kecil dan sering lebih aman.');

console.log(doc.wordCount);
console.log(doc.toMarkdown());
console.log(doc.toPlainText());
```

- `Document` menyimpan blok terstruktur dan metadata (`title`, `author`, `createdAt`).
- Builder `heading`, `paragraph`, `list`, `code`, dan `quote` dapat dirangkai.
- `toMarkdown` dan `toPlainText` merender isi dokumen untuk disimpan atau dikirim.
- `wordCount` menghitung jumlah kata dari seluruh blok.

## Dokumentasi

- [README ekosistem](https://github.com/saipul12c/quoravel#readme)
- [Dokumentasi & arsitektur](https://github.com/saipul12c/quoravel/tree/main/docs)

## Lisensi

MIT
