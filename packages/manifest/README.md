# @quoravel/manifest

Model manifest aplikasi Quoravel: definisi bertipe, validasi runtime, parsing, merge, dan serialisasi untuk dokumen bergaya `quoravel.manifest.json`.

## Instalasi

```bash
npm install @quoravel/manifest@beta
```

## Contoh

```ts
import { mergeManifests, parseManifest } from '@quoravel/manifest';

const manifest = parseManifest({
  name: 'demo',
  version: '1.0.0',
  providers: ['@quoravel/core'],
});

const merged = mergeManifests(manifest, {
  name: 'demo',
  version: '1.1.0',
  modules: ['auth'],
});

console.log(merged.version); // '1.1.0'
console.log(merged.providers); // ['@quoravel/core']
console.log(merged.modules); // ['auth']
```

- `validateManifest` mengembalikan `{ valid, errors }` tanpa melempar error.
- `parseManifest` melempar error berisi daftar masalah bila manifest tidak valid.
- `mergeManifests` memenangkan nilai skalar dari manifest kedua dan menggabungkan daftar.
- `serializeManifest` menghasilkan JSON berindentasi dua spasi.

## Dokumentasi

- [README ekosistem](https://github.com/saipul12c/quoravel#readme)
- [Dokumentasi & arsitektur](https://github.com/saipul12c/quoravel/tree/main/docs)

## Lisensi

MIT
