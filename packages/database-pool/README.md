# @quoravel/database-pool

Pool koneksi database generik untuk Quoravel. Resource dibuat sesuai permintaan, dipakai ulang, divalidasi, dan dibatasi jumlah maksimumnya. Penunggu resource akan menerima koneksi yang baru dikembalikan. Paket ini isomorphic — tidak memakai timer atau API Node tertentu.

## Instalasi

```bash
npm install @quoravel/database-pool@beta
```

## Contoh

```ts
import { createConnectionPool } from '@quoravel/database-pool';

const pool = createConnectionPool({
  create: () => connectDatabase(), // T = Connection
  destroy: (connection) => connection.close(),
  validate: (connection) => connection.isAlive(),
  max: 20,
  min: 2,
  idleTimeoutMs: 30_000,
});

const connection = await pool.acquire();
try {
  await connection.query('select 1');
} finally {
  pool.release(connection);
}

// Acquire + release otomatis:
const rows = await pool.use((connection) => connection.query('select * from users'));

console.log(pool.stats()); // { size, idle, active, waiting, created, destroyed }
await pool.drain(); // tutup semua koneksi idle
```

- `acquire()` menunggu bila `max` tercapai; `release()` meneruskan resource ke penunggu berikutnya.
- `use(callback)` melepas resource otomatis, termasuk saat callback melempar error.
- `discard(resource)` membuang koneksi rusak alih-alih memakainya ulang.
- `validate` dan `idleTimeoutMs` menjaga pool tidak membagikan koneksi basi.

## Dokumentasi

- [README ekosistem](https://github.com/saipul12c/quoravel#readme)
- [Dokumentasi & arsitektur](https://github.com/saipul12c/quoravel/tree/main/docs)

## Lisensi

MIT
