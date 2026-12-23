# @quoravel/payments

Abstraksi payment provider untuk Quoravel: kontrak `PaymentProvider`, registri provider, dan implementasi in-memory untuk pengembangan lokal.

> **Penting:** `createMemoryProvider()` hanya fake provider untuk development dan testing. Provider ini tidak memproses uang, tidak terhubung ke bank/payment gateway, dan tidak menyimpan state secara persisten. Jangan gunakan sebagai integrasi pembayaran produksi.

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
  // Amount menggunakan satuan terkecil mata uang (mis. rupiah untuk IDR).
  amount: 99000,
  currency: 'IDR',
  reference: 'order_7',
});
const captured = await provider.capture(intent.id);
const refund = await provider.refund({ intentId: captured.id, reason: 'duplikat' });
```

## Aturan lifecycle memory provider

- Amount intent dan refund harus berupa positive safe integer dalam minor currency unit.
- Currency harus berupa kode tiga huruf dan dinormalisasi menjadi uppercase.
- Capture hanya dapat dilakukan satu kali dari status `pending`.
- Refund hanya dapat dilakukan setelah capture.
- Partial refund diperbolehkan, tetapi total seluruh refund tidak boleh melebihi amount intent.
- Refund penuh mengubah status intent menjadi `refunded`; refund berikutnya ditolak.

## Komponen

- `PaymentProvider` adalah kontrak yang dapat diimplementasikan gateway nyata.
- `ProviderRegistry` menyimpan provider berdasarkan nama dan menolak duplikat.
- `createMemoryProvider()` cocok untuk pengembangan lokal dan pengujian saja.

## Dokumentasi

- [README ekosistem](https://github.com/saipul12c/quoravel#readme)
- [Dokumentasi & arsitektur](https://github.com/saipul12c/quoravel/tree/main/docs)

## Lisensi

MIT
