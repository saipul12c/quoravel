# @quoravel/transactions

Manajemen transaksi database untuk Quoravel: menjalankan blok kerja secara atomik, mendukung savepoint bertingkat, level isolasi, dan percobaan ulang otomatis. Driver cukup menyediakan `begin`, `commit`, `rollback`, dan `exec`.

## Instalasi

```bash
npm install @quoravel/transactions@beta
```

## Contoh

```ts
import { createTransactionManager } from '@quoravel/transactions';
import type { TransactionDriver } from '@quoravel/transactions';

declare const driver: TransactionDriver;

const manager = createTransactionManager(driver);

await manager.run(
  async (tx) => {
    await tx.exec("update accounts set balance = balance - 100 where id = 'a'");

    const savepoint = await tx.savepoint();
    try {
      await tx.exec("update accounts set balance = balance + 100 where id = 'b'");
    } catch {
      await tx.rollbackTo(savepoint);
    }
  },
  { attempts: 3, isolation: 'serializable' },
);
```

- `run` melakukan `begin`, menjalankan callback, lalu `commit`; error memicu `rollback`.
- `attempts` mengulang transaksi yang gagal (mis. deadlock sementara).
- `savepoint`, `rollbackTo`, dan `release` memberi kontrol granular di dalam transaksi.
- `finish()` dipanggil otomatis oleh manager; `tx.active` menjadi `false` setelahnya.

## Dokumentasi

- [README ekosistem](https://github.com/saipul12c/quoravel#readme)
- [Dokumentasi & arsitektur](https://github.com/saipul12c/quoravel/tree/main/docs)

## Lisensi

MIT
