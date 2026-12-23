# @quoravel/payments

Abstraksi payment provider untuk Quoravel: kontrak `PaymentProvider`, registri provider, dan implementasi in-memory untuk pengembangan lokal.

## Instalasi

```bash
npm install @quoravel/payments@beta
```

## Contoh

```ts
import { ProviderRegistry, createMemoryProvider } from '@quoravel/payments';

const registry = new ProviderRegistry().register(createMemoryProvider());
const provider = registry.get('memory');

const intent = await provider.createIntent({
  amount: 99000,
  currency: 'IDR',
  reference: 'order_7',
});
const captured = await provider.capture(intent.id);
const refund = await provider.refund({ intentId: captured.id, reason: 'duplikat' });
```

- `PaymentProvider` adalah kontrak yang dapat diimplementasikan gateway nyata.
- `ProviderRegistry` menyimpan provider berdasarkan nama dan menolak duplikat.
- `createMemoryProvider()` cocok untuk pengembangan lokal dan pengujian.

## Dokumentasi

- [README ekosistem](https://github.com/saipul12c/quoravel#readme)
- [Dokumentasi & arsitektur](https://github.com/saipul12c/quoravel/tree/main/docs)

## Lisensi

MIT
