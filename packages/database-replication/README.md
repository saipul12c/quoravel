# @quoravel/database-replication

Pemisahan baca/tulis untuk database yang direplikasi. Operasi tulis diarahkan ke primary, operasi baca disebar ke replika yang sehat. Tersedia strategi `round-robin`, `least-lag`, dan `random`, plus sticky read agar pembacaan tepat setelah penulisan tidak tertinggal replikasi.

## Instalasi

```bash
npm install @quoravel/database-replication@beta
```

## Contoh

```ts
import { createReplication } from '@quoravel/database-replication';

const replication = createReplication({
  primary: { name: 'primary', connection: primaryConnection },
  replicas: [
    { name: 'replica-1', connection: replicaOne, lagMs: 40 },
    { name: 'replica-2', connection: replicaTwo, lagMs: 120 },
  ],
  strategy: 'least-lag',
  stickyReadMs: 500,
});

await replication.write().execute('update users set name = $1 where id = $2', ['Ana', 1]);
const reader = replication.read(); // primary selama 500 ms setelah tulis
await reader.query('select * from users');

replication.markUnhealthy('replica-1');
console.log(replication.stats()); // { primary, replicas, reads, writes, stickyReads }
```

- `write()` selalu mengembalikan koneksi primary dan mencatat waktunya.
- `read()` memilih replika sehat; bila tidak ada, fallback ke primary.
- `markUnhealthy` / `markHealthy` mengeluarkan atau mengembalikan replika dari rotasi.
- `stats()` berguna untuk observability distribusi baca/tulis.

## Dokumentasi

- [README ekosistem](https://github.com/saipul12c/quoravel#readme)
- [Dokumentasi & arsitektur](https://github.com/saipul12c/quoravel/tree/main/docs)

## Lisensi

MIT
