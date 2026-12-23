# @quoravel/quotas

Pelacakan dan penegakan kuota resource untuk Quoravel, lengkap dengan jendela waktu rolling dan error khusus saat batas terlampaui.

## Instalasi

```bash
npm install @quoravel/quotas@beta
```

## Contoh

```ts
import { QuotaExceededError, QuotaManager } from '@quoravel/quotas';

const quotas = new QuotaManager().define({
  resource: 'api.requests',
  limit: 1000,
  windowMs: 60_000,
});

quotas.consume('api.requests', 10);
console.log(quotas.usageOf('api.requests').remaining); // 990

try {
  quotas.consume('api.requests', 5000);
} catch (error) {
  if (error instanceof QuotaExceededError) console.warn(error.message);
}
```

- `define()` mendaftarkan batas dan jendela reset untuk sebuah resource.
- `consume()` dan `release()` memperbarui pemakaian secara atomik di memori.
- `canConsume()` mengecek ketersediaan tanpa mengubah pemakaian.
- `reset()` mengosongkan satu resource atau seluruh pencatatan.

## Dokumentasi

- [README ekosistem](https://github.com/saipul12c/quoravel#readme)
- [Dokumentasi & arsitektur](https://github.com/saipul12c/quoravel/tree/main/docs)

## Lisensi

MIT
