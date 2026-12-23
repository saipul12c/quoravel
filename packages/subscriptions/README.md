# @quoravel/subscriptions

Manajemen siklus langganan untuk Quoravel: mulai periode, perpanjangan, pembatalan di akhir periode, dan penyelarasan status dengan waktu berjalan.

## Instalasi

```bash
npm install @quoravel/subscriptions@beta
```

## Contoh

```ts
import { SubscriptionManager } from '@quoravel/subscriptions';

const subscriptions = new SubscriptionManager();
const plan = {
  id: 'pro-monthly',
  name: 'Pro',
  period: 'monthly' as const,
  amount: 150000,
  currency: 'IDR',
  trialDays: 14,
};

const subscription = subscriptions.start('cust_42', plan);
subscriptions.isActive(subscription.id); // true selama masa trial

subscriptions.cancel(subscription.id); // aktif sampai akhir periode
subscriptions.refresh(subscription.id); // menyelaraskan status dengan waktu
```

- `start()` membuat langganan trial bila plan memiliki `trialDays`.
- `cancel()` tanpa argumen kedua menandai pembatalan di akhir periode.
- `renew()` memperpanjang periode dari tanggal berakhir sebelumnya.
- `refresh()` memindahkan status ke `past_due` atau `expired` saat periode habis.

## Dokumentasi

- [README ekosistem](https://github.com/saipul12c/quoravel#readme)
- [Dokumentasi & arsitektur](https://github.com/saipul12c/quoravel/tree/main/docs)

## Lisensi

MIT
