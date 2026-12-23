# @quoravel/inspector

Inspeksi runtime Quoravel: mengubah nilai apa pun menjadi teks yang mudah dibaca atau deskripsi terstruktur, lengkap dengan perlindungan referensi melingkar dan batas kedalaman.

## Instalasi

```bash
npm install @quoravel/inspector@beta
```

## Contoh

```ts
import { createFormatter, describe, inspect } from '@quoravel/inspector';

inspect({ id: 1, tags: ['a', 'b'], nested: { ok: true } });
// '{ id: 1, tags: ["a", "b"], nested: { ok: true } }'

const cyclic: Record<string, unknown> = {};
cyclic['self'] = cyclic;
inspect(cyclic); // '{ self: [Circular] }'

describe(new Map([['a', 1]]));
// { kind: 'map', constructor: 'Map', size: 1, summary: 'Map(1)' }

const money = createFormatter(
  'money',
  (value) => typeof value === 'number' && Number.isInteger(value),
  (value) => `Rp${String(value)}`,
);
inspect(15000, { formatters: [money] }); // 'Rp15000'
```

- `inspect` merender array, objek, `Map`, `Set`, dan nilai primitif; referensi melingkar ditandai `[Circular]`.
- `describe` mengembalikan `kind`, `constructor`, `size`, dan `summary` tanpa merender isi.
- `createFormatter` mendaftarkan formatter khusus yang dicek lebih dulu; atur lewat opsi `formatters`.
- `depth` dan `maxEntries` membatasi keluaran untuk struktur yang besar.

## Dokumentasi

- [README ekosistem](https://github.com/saipul12c/quoravel#readme)
- [Dokumentasi & arsitektur](https://github.com/saipul12c/quoravel/tree/main/docs)

## Lisensi

MIT
