# @quoravel/query-builder

Query builder SQL ringan untuk Quoravel. Identifier (tabel, kolom, arah) divalidasi, sementara semua nilai dikirim sebagai parameter sehingga aman dari injeksi. Placeholder menyesuaikan dialect: `?` untuk MySQL/SQLite dan `$n` untuk PostgreSQL.

## Instalasi

```bash
npm install @quoravel/query-builder@beta
```

## Contoh

```ts
import { createQueryBuilder } from '@quoravel/query-builder';

const { sql, bindings } = createQueryBuilder('users', { dialect: 'postgres' })
  .select('id', 'email')
  .where('status', '=', 'active')
  .orWhere('role', '=', 'admin')
  .whereIn('country', ['id', 'sg'])
  .whereNotNull('email')
  .orderBy('email', 'asc')
  .limit(10)
  .offset(20)
  .compile();

// select id, email from users
//   where status = $1 or role = $2 and country in ($3, $4) and email is not null
//   order by email asc limit $5 offset $6
```

- `where` / `orWhere` menerima operator (`=`, `!=`, `>`, `like`, ...) dan nilai apa pun.
- `whereIn`, `whereNull`, dan `whereNotNull` menangani bentuk kondisi khusus.
- `groupBy`, `orderBy`, `limit`, dan `offset` melengkapi klausa SQL.
- `compile()` mengembalikan `{ sql, bindings }`; `toSql()` hanya SQL-nya.

## Dokumentasi

- [README ekosistem](https://github.com/saipul12c/quoravel#readme)
- [Dokumentasi & arsitektur](https://github.com/saipul12c/quoravel/tree/main/docs)

## Lisensi

MIT
