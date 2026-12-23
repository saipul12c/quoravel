# @quoravel/policy

Mesin kebijakan berbasis aturan untuk Quoravel. Aturan dievaluasi berdasarkan prioritas dan pola aksi/resource, dengan penolakan sebagai default.

## Instalasi

```bash
npm install @quoravel/policy@beta
```

## Contoh

```ts
import { PolicyEngine } from '@quoravel/policy';

const policies = new PolicyEngine()
  .add({
    id: 'admin-all',
    effect: 'allow',
    actions: ['*'],
    resources: ['*'],
    when: (context) => context.subject.roles?.includes('admin') ?? false,
  })
  .add({
    id: 'invoice-read',
    effect: 'allow',
    actions: ['invoice.read'],
    resources: ['invoice.*'],
    priority: 5,
  });

policies.can({ action: 'invoice.read', resource: 'invoice.42', subject: { id: 'u_1' } }); // true

policies.evaluate({ action: 'invoice.delete', resource: 'invoice.42', subject: { id: 'u_1' } });
// { allowed: false, effect: 'abstain', reason: 'Tidak ada aturan yang cocok; ...' }
```

- Pola `*` cocok dengan semua nilai, sedangkan `invoice.*` cocok dengan awalan `invoice.`.
- Prioritas lebih besar dievaluasi lebih dulu; aturan pertama yang cocok menang.
- `evaluate()` mengembalikan alasan keputusan, `can()` hanya boolean.

## Dokumentasi

- [README ekosistem](https://github.com/saipul12c/quoravel#readme)
- [Dokumentasi & arsitektur](https://github.com/saipul12c/quoravel/tree/main/docs)

## Lisensi

MIT
