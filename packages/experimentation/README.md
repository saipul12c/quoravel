# @quoravel/experimentation

A/B testing untuk Quoravel: definisikan eksperimen berbobot, tetapkan subject ke varian secara deterministik (sticky), dan lacak exposure per varian.

## Instalasi

```bash
npm install @quoravel/experimentation@beta
```

## Contoh

```ts
import { createExperiments } from '@quoravel/experimentation';

const experiments = createExperiments({
  onExposure: (assignment) => console.log(assignment.experiment, assignment.variant),
});

experiments.define({
  key: 'checkout-copy',
  variants: [
    { name: 'control', weight: 1 },
    { name: 'urgent', weight: 1 },
  ],
});

const assignment = experiments.assign('checkout-copy', 'user-42');
console.log(assignment?.variant);

console.log(experiments.results());
// [{ experiment: 'checkout-copy', variants: [{ variant: 'control', exposures: 1 }, ...] }]
```

- `define` mendaftarkan eksperimen; definisi ulang mempertahankan assignment yang sudah ada.
- `assign` memilih varian berdasarkan hash `key:subject` dan bobot, lalu mencatat exposure.
- `variant` mengembalikan assignment yang sama tanpa mencatat exposure.
- `enabled: false` menonaktifkan assignment; `reset` membersihkan data eksperimen.

## Dokumentasi

- [README ekosistem](https://github.com/saipul12c/quoravel#readme)
- [Dokumentasi & arsitektur](https://github.com/saipul12c/quoravel/tree/main/docs)

## Lisensi

MIT
