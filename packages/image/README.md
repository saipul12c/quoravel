# @quoravel/image

Utilitas manipulasi gambar untuk Quoravel tanpa dependensi: deteksi tipe MIME dari magic bytes, pembacaan dimensi dari header PNG/GIF/WebP/JPEG, dan perhitungan ukuran `contain`/`cover`.

## Instalasi

```bash
npm install @quoravel/image@beta
```

## Contoh

```ts
import { fit, inspectImage, parseDimensions } from '@quoravel/image';

const info = await inspectImage(blob);
if (info) {
  console.log(info.mimeType, info.width, info.height);
  console.log(fit(info, { width: 400, height: 400 }, 'cover'));
}

const bytes = new Uint8Array(await blob.arrayBuffer());
console.log(parseDimensions(bytes));
```

- `detectMimeType` dan `parseDimensions` bekerja langsung pada `Uint8Array` tanpa decoder.
- `fit` menghitung ukuran hasil untuk mode `contain` (muat penuh) atau `cover` (penuhi area).
- `aspectRatio` mengembalikan rasio lebar terhadap tinggi.
- `inspectImage` menggabungkan deteksi tipe dan dimensi dari sebuah `Blob`.

## Dokumentasi

- [README ekosistem](https://github.com/saipul12c/quoravel#readme)
- [Dokumentasi & arsitektur](https://github.com/saipul12c/quoravel/tree/main/docs)

## Lisensi

MIT
