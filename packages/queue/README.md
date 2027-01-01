# @quoravel/queue

Job queue untuk Quoravel: handler bernama, retry, job tertunda, dan driver yang dapat diganti.

## Instalasi

```bash
npm install @quoravel/queue@beta
```

## Contoh

```ts
import { createQueue } from '@quoravel/queue';

const queue = createQueue();

queue.register('email.send', async (data: { to: string }, job) => {
  console.log(`percobaan ${job.attempts}/${job.maxAttempts}`);
  await mailer.send(data.to);
});

await queue.push('email.send', { to: 'user@example.com' }, { maxAttempts: 5 });
await queue.push('email.send', { to: 'lagi@example.com' }, { delayMs: 60_000 });

await queue.process(); // jalankan seluruh job yang tersedia
queue.failedJobs();    // job yang habis percobaan
await queue.retryFailed();
```

Driver kustom dapat tetap mengimplementasikan kontrak dasar `QueueDriver` (`push`, `pop`, `size`, `clear`). Driver yang juga mengimplementasikan `LeasedQueueDriver` menyediakan `claim`, `acknowledge`, dan `retryClaim`; `Queue.process()` otomatis memakai protokol lease tersebut. Untuk SQLite/PostgreSQL, `SqlQueueDriver` membuat tabel job dan tabel claim saat `ensureSchema()`. Job tidak dihapus saat diklaim: claim memiliki token dan batas waktu, worker yang crash akan membuat lease kedaluwarsa dan job dapat diklaim ulang. PostgreSQL memakai `FOR UPDATE SKIP LOCKED`; SQLite tetap membutuhkan konfigurasi write-lock dan retry SQLITE_BUSY dari host. Handler berjalan di luar transaksi. Ini memberikan **at-least-once delivery**, bukan exactly-once: lease harus lebih panjang daripada durasi handler, handler tetap wajib idempoten, dan efek eksternal perlu idempotency key/transactional outbox.

## Dokumentasi

- [README ekosistem](https://github.com/saipul12c/quoravel#readme)
- [Dokumentasi & arsitektur](https://github.com/saipul12c/quoravel/tree/main/docs)

## Lisensi

MIT


### Leased processing

```ts
import { createQueue, SqlQueueDriver } from '@quoravel/queue';

const driver = new SqlQueueDriver(sqlConnection);
await driver.ensureSchema();
const queue = createQueue(driver, { leaseMs: 120_000, retryDelayMs: 2_000 });
queue.register('reports.generate', async (payload, job) => {
  // Make external side effects idempotent using job.id.
  await generateReport(payload, { idempotencyKey: job.id });
});
await queue.process(20);
```

A worker must finish before its lease expires. There is currently no lease heartbeat/renewal API; set a conservative lease duration and keep handlers idempotent. Expired leases can be reclaimed by another worker. A crash after the external side effect but before acknowledgement may cause redelivery.
