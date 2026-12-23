# @quoravel/uploads

Manajemen unggahan berkas untuk Quoravel: validasi ukuran, tipe MIME, dan ekstensi, kumpulan banyak berkas per field, serta pembentukan `FormData` siap kirim.

## Instalasi

```bash
npm install @quoravel/uploads@beta
```

## Contoh

```ts
import { UploadManager } from '@quoravel/uploads';

const uploads = new UploadManager();
const inputFile = new File(['halo'], 'avatar.png', { type: 'image/png' });
uploads.add(inputFile, 'avatar');

const rule = { maxSize: 2 * 1024 * 1024, allowedTypes: ['image/png', 'image/jpeg'] };

for (const file of uploads.all()) {
  const errors = file.validate(rule);
  if (errors.length > 0) console.warn(file.info.name, errors);
}

const form = uploads.toFormData();
await fetch('/api/avatar', { method: 'POST', body: form });
```

- `validateFile` memeriksa `maxSize`, `allowedTypes`, dan `allowedExtensions` sekaligus.
- `UploadedFile` membungkus `File` dengan metadata (`info`), pembacaan `text()`/`bytes()`, dan validasi.
- `UploadManager` mengumpulkan berkas dari beberapa field lalu mengubahnya menjadi `FormData`.

## Dokumentasi

- [README ekosistem](https://github.com/saipul12c/quoravel#readme)
- [Dokumentasi & arsitektur](https://github.com/saipul12c/quoravel/tree/main/docs)

## Lisensi

MIT
