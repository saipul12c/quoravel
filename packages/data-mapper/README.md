# @quoravel/data-mapper

Pemetaan data dua arah untuk Quoravel: ubah baris database (`snake_case`) menjadi entity aplikasi (`camelCase`) dan sebaliknya. Setiap properti dapat diberi transformasi sendiri, dan helper `mapKeys` menangani konversi kunci secara massal.

## Instalasi

```bash
npm install @quoravel/data-mapper@beta
```

## Contoh

```ts
import { DataMapper, mapKeys, snakeToCamel } from '@quoravel/data-mapper';

type UserRow = { user_id: number; full_name: string; email_address: string };
type User = { id: number; fullName: string; emailAddress: string };

const users = new DataMapper<UserRow, User>([
  { from: 'user_id', to: 'id' },
  { from: 'full_name', to: 'fullName', transform: (value) => String(value).trim() },
  { from: 'email_address', to: 'emailAddress' },
]);

const user = users.toTarget({
  user_id: 1,
  full_name: ' Ana ',
  email_address: 'ana@example.com',
});
// { id: 1, fullName: 'Ana', emailAddress: 'ana@example.com' }

const row = users.toSource(user);
// { user_id: 1, full_name: 'Ana', email_address: 'ana@example.com' }

const camel = mapKeys({ user_id: 1 }, snakeToCamel); // { userId: 1 }
```

- `DataMapper` memakai satu daftar mapping untuk kedua arah; properti target duplikat ditolak.
- `transform` menerima nilai mentah dan mengembalikan nilai yang sudah dinormalisasi.
- `mapKeys` + `snakeToCamel` / `camelToSnake` untuk konversi kunci cepat, dengan opsi `deep`.
- `toCamelCaseKeys` dan `toSnakeCaseKeys` adalah pembungkus siap pakai.

## Dokumentasi

- [README ekosistem](https://github.com/saipul12c/quoravel#readme)
- [Dokumentasi & arsitektur](https://github.com/saipul12c/quoravel/tree/main/docs)

## Lisensi

MIT
