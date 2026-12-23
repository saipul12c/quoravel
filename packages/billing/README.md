# @quoravel/billing

Primitif billing untuk Quoravel: nilai uang dalam minor unit, pembentukan invoice, dan perhitungan total tanpa galat floating point.

## Instalasi

```bash
npm install @quoravel/billing@beta
```

## Contoh

```ts
import { InvoiceBuilder, formatMoney, isOverdue, money } from '@quoravel/billing';

const invoice = new InvoiceBuilder('inv_001', 'cust_42', 'IDR')
  .addLine('Langganan Pro', money(150000, 'IDR'))
  .addLine('Kursi tambahan', money(50000, 'IDR'), 3)
  .withDueDate('2026-01-31T00:00:00.000Z')
  .build();

console.log(formatMoney(invoice.total)); // Rp 300.000
console.log(isOverdue(invoice)); // false bila belum jatuh tempo
```

- `money()` menyimpan nominal sebagai minor unit bilangan bulat.
- `InvoiceBuilder` memvalidasi mata uang setiap baris dan menghitung total otomatis.
- `isOverdue()` membantu menandai invoice yang melewati jatuh tempo.

## Dokumentasi

- [README ekosistem](https://github.com/saipul12c/quoravel#readme)
- [Dokumentasi & arsitektur](https://github.com/saipul12c/quoravel/tree/main/docs)

## Lisensi

MIT
