# @quoravel/database

Abstraksi database dan manajemen koneksi untuk Quoravel. Paket ini tidak membawa driver native: driver konkret (`@quoravel/orm` atau adapter pengguna) didaftarkan saat runtime.

## Instalasi

```bash
npm install @quoravel/database@beta
```

## Contoh

```ts
import { createDatabase } from '@quoravel/database';
import { createSqliteDriver } from './app/Support/sqlite-driver'; // adapter Anda

const db = createDatabase({
  default: 'primary',
  connections: {
    primary: { driver: 'sqlite', database: 'database/database.sqlite' },
    reporting: { driver: 'postgres', url: process.env.DB_URL },
  },
});

db.registerDriver('sqlite', (config) => createSqliteDriver(config.database ?? 'database.sqlite'));

const driver = await db.connect(); // koneksi default
await db.transaction(async (tx) => {
  await tx.execute('insert into posts (title) values (?)', ['Halo']);
});
await db.closeAll();
```

`DriverFactory` boleh mengembalikan driver secara sinkron maupun `Promise`, sehingga adapter yang membuka koneksi secara asinkron (mis. pool PostgreSQL) tetap kompatibel.

## Dokumentasi

- [README ekosistem](https://github.com/saipul12c/quoravel#readme)
- [Dokumentasi & arsitektur](https://github.com/saipul12c/quoravel/tree/main/docs)

## Lisensi

MIT
