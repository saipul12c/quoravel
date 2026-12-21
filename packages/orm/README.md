# @quoravel/orm

Query builder berparameter (anti SQL injection), driver SQLite (`better-sqlite3`) dan PostgreSQL (`pg`), migrasi `up`/`down`, serta model dasar.

## Instalasi

```bash
npm install @quoravel/orm@beta
```

## Contoh

```ts
import { Connection } from '@quoravel/orm';

const db = await Connection.open({ driver: 'sqlite', database: 'database.sqlite' });
const user = await db.table('users').where('email', 'a@b.c').first();
await db.table('todos').insert({ title: 'Baru', done: 0 });
await db.close();
```

## Dokumentasi

- [README ekosistem](https://github.com/saipul12c/quoravel#readme)
- [Dokumentasi & arsitektur](https://github.com/saipul12c/quoravel/tree/main/docs)

## Lisensi

MIT
