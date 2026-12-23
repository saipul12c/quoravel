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

Driver kustom cukup mengimplementasikan `QueueDriver` (`push`, `pop`, `size`, `clear`) untuk memakai Redis, database, atau broker lain.

## Dokumentasi

- [README ekosistem](https://github.com/saipul12c/quoravel#readme)
- [Dokumentasi & arsitektur](https://github.com/saipul12c/quoravel/tree/main/docs)

## Lisensi

MIT
