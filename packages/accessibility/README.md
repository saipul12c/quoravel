# @quoravel/accessibility

Utilitas aksesibilitas untuk Quoravel: pemeriksaan kontras warna WCAG, penemuan elemen focusable, focus trap untuk dialog, dan helper gaya visual. Aman diimpor di server karena helper DOM baru menyentuh `document` saat dipanggil.

## Instalasi

```bash
npm install @quoravel/accessibility@beta
```

## Contoh

```ts
import {
  contrastRatio,
  meetsWcag,
  createFocusTrap,
  prefersReducedMotion,
} from '@quoravel/accessibility';

contrastRatio('#111827', '#ffffff'); // sekitar 17.7
meetsWcag(contrastRatio('#2563eb', '#ffffff'), 'AA'); // true

const dialog = document.querySelector<HTMLElement>('#dialog');
if (dialog) {
  const trap = createFocusTrap(dialog, { returnFocus: true });
  trap.activate();
  // ... interaksi dialog ...
  trap.deactivate();
}

if (prefersReducedMotion()) {
  // lewati animasi
}
```

- `contrastRatio` menerima hex 3 atau 6 digit dan mengembalikan rasio WCAG.
- `meetsWcag` memeriksa ambang `AA`/`AAA` untuk teks normal atau besar.
- `createFocusTrap` menjaga fokus tetap di dalam container dan mengembalikannya saat ditutup.

## Dokumentasi

- [README ekosistem](https://github.com/saipul12c/quoravel#readme)
- [Dokumentasi & arsitektur](https://github.com/saipul12c/quoravel/tree/main/docs)

## Lisensi

MIT
