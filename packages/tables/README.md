# @quoravel/tables

State tabel data headless untuk Quoravel: kolom bertipe, sorting, filtering, dan pagination tanpa ketergantungan rendering. Cocok dipadukan dengan komponen UI apa pun.

## Instalasi

```bash
npm install @quoravel/tables@beta
```

## Contoh

```ts
import { DataTable } from '@quoravel/tables';

interface User {
  id: number;
  name: string;
  age: number;
}

const table = new DataTable<User>({
  columns: [
    { id: 'name', header: 'Nama', accessor: (user) => user.name },
    { id: 'age', header: 'Usia', accessor: (user) => user.age, align: 'right' },
  ],
  rows: [
    { id: 1, name: 'Sari', age: 31 },
    { id: 2, name: 'Budi', age: 24 },
  ],
  pageSize: 1,
  filter: (user, query) => user.name.toLowerCase().includes(query.toLowerCase()),
});

table.state.pageRows; // [{ id: 1, name: 'Sari', age: 31 }]
table.toggleSort('age'); // urut naik
table.nextPage();
table.setQuery('budi'); // kembali ke halaman pertama
```

- `state` menghitung baris hasil filter, urutan, dan potongan halaman saat diakses.
- `toggleSort` berputar antara naik, turun, dan tanpa urutan.
- `setQuery` mereset halaman; `setPage`/`nextPage`/`previousPage` mengatur navigasi.

## Dokumentasi

- [README ekosistem](https://github.com/saipul12c/quoravel#readme)
- [Dokumentasi & arsitektur](https://github.com/saipul12c/quoravel/tree/main/docs)

## Lisensi

MIT
