# @quoravel/metadata

Manajemen metadata Quoravel: penyimpanan bertipe berbasis `Map` dengan kunci bernamespace, merge untuk nilai objek, daftar berprefiks, dan ekspor snapshot.

## Instalasi

```bash
npm install @quoravel/metadata@beta
```

## Contoh

```ts
import { createMetadata } from '@quoravel/metadata';

const metadata = createMetadata({ app: 'demo' });

metadata.set('config', { debug: true });
metadata.merge('config', { debug: false });

console.log(metadata.require<{ debug: boolean }>('config')); // { debug: false }
console.log(metadata.list('con').map((entry) => entry.key)); // ['config']
console.log(metadata.toObject()); // { app: 'demo', config: { debug: false } }
```

- `set` / `get` / `require` menyimpan dan membaca nilai bertipe.
- `merge` menggabungkan patch ke nilai objek yang sudah ada.
- `list(prefix)` menyaring entri berdasarkan awalan kunci.
- `toObject` menghasilkan snapshot objek biasa dari seluruh metadata.

## Dokumentasi

- [README ekosistem](https://github.com/saipul12c/quoravel#readme)
- [Dokumentasi & arsitektur](https://github.com/saipul12c/quoravel/tree/main/docs)

## Lisensi

MIT
