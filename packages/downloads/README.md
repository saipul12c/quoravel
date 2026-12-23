# @quoravel/downloads

Manajemen unduhan berkas untuk Quoravel: mendeskripsikan payload yang akan diunduh, menurunkan header respons (`Content-Type`, `Content-Length`, `Content-Disposition`), dan menyajikannya sebagai `Blob`.

## Instalasi

```bash
npm install @quoravel/downloads@beta
```

## Contoh

```ts
import { Download, DownloadManager } from '@quoravel/downloads';

const report = new Download(
  'id,nama\n1,Andi\n',
  { filename: 'laporan.csv', mimeType: 'text/csv; charset=utf-8' },
);

const { headers, size } = await report.describe();
console.log(headers['Content-Disposition'], size);

const manager = new DownloadManager();
manager.register('laporan', report);
console.log(await manager.headers('laporan'));
```

- `Download` membungkus `Blob`, `string`, atau `Uint8Array` dan menyediakan `blob`, `bytes()`, `text()`, serta `describe()`.
- `contentDisposition` menghasilkan header dengan fallback ASCII dan nama UTF-8.
- `DownloadManager` menyimpan unduhan berdasarkan key agar bisa dicari kembali oleh route.

## Dokumentasi

- [README ekosistem](https://github.com/saipul12c/quoravel#readme)
- [Dokumentasi & arsitektur](https://github.com/saipul12c/quoravel/tree/main/docs)

## Lisensi

MIT
