# @quoravel/filesystem

Abstraksi filesystem untuk Quoravel: satu antarmuka adapter async yang dipakai bersama oleh penyimpanan lokal, memori, atau remote, plus implementasi in-memory untuk pengujian.

## Instalasi

```bash
npm install @quoravel/filesystem@beta
```

## Contoh

```ts
import { MemoryFilesystem, normalizePath } from '@quoravel/filesystem';

const disk = new MemoryFilesystem();

await disk.write('logs/app.txt', 'baris pertama\n');
await disk.append('logs/app.txt', 'baris kedua\n');

console.log(await disk.read('logs/app.txt'));
console.log(await disk.list('logs'));
console.log(normalizePath('logs/../logs/app.txt')); // logs/app.txt
```

- `FilesystemAdapter` mendefinisikan operasi dasar: `exists`, `read`, `write`, `append`, `delete`, `stat`, dan `list`.
- `MemoryFilesystem` menyimpan berkas di memori, cocok untuk pengujian tanpa menyentuh disk.
- `normalizePath` merapikan separator serta segmen `.` dan `..` sebelum path dipakai adapter.

## Dokumentasi

- [README ekosistem](https://github.com/saipul12c/quoravel#readme)
- [Dokumentasi & arsitektur](https://github.com/saipul12c/quoravel/tree/main/docs)

## Lisensi

MIT
