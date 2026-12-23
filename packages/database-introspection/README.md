# @quoravel/database-introspection

Inspeksi struktur database untuk Quoravel: baca daftar tabel beserta kolomnya dari adapter apa pun, ambil snapshot skema, dan bandingkan dua snapshot untuk melihat perubahan. Berguna untuk drift detection, generator migrasi, atau dokumentasi otomatis.

## Instalasi

```bash
npm install @quoravel/database-introspection@beta
```

## Contoh

```ts
import { SchemaIntrospector } from '@quoravel/database-introspection';
import type { SchemaSnapshot } from '@quoravel/database-introspection';

const introspector = new SchemaIntrospector({
  async listTables() {
    return [
      {
        name: 'users',
        columns: [
          { name: 'id', type: 'integer', nullable: false, defaultValue: null, primaryKey: true },
          { name: 'email', type: 'text', nullable: false, defaultValue: null },
        ],
      },
    ];
  },
});

const snapshot = await introspector.snapshot();
console.log(await introspector.tableNames()); // ['users']
console.log(await introspector.columns('users'));

// Bandingkan dengan snapshot sebelumnya:
const changes = await introspector.diff(previousSnapshot as SchemaSnapshot);
// [{ kind: 'column-added', table: 'users', column: 'name', detail: 'text' }]
```

- `tables()` mengembalikan definisi tabel terurut berdasarkan nama.
- `snapshot()` membekukan struktur saat ini (dengan `capturedAt`) untuk dibandingkan nanti.
- `diff()` menghasilkan daftar perubahan: tabel/kolom ditambah, dihapus, atau berubah.
- Adapter cukup mengimplementasikan `listTables()`; driver SQL apa pun bisa dipakai.

## Dokumentasi

- [README ekosistem](https://github.com/saipul12c/quoravel#readme)
- [Dokumentasi & arsitektur](https://github.com/saipul12c/quoravel/tree/main/docs)

## Lisensi

MIT
