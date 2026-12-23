# @quoravel/error-tracking

Pelacakan error untuk Quoravel: error dikelompokkan berdasarkan fingerprint, kemunculannya dihitung, dan waktu pertama/terakhir terlihat beserta stack serta konteks terbaru disimpan.

## Instalasi

```bash
npm install @quoravel/error-tracking@beta
```

## Contoh

```ts
import { createErrorTracker, fingerprintError } from '@quoravel/error-tracking';

const tracker = createErrorTracker({
  onCapture: (entry) => console.log(entry.fingerprint, entry.occurrences),
});

try {
  throw new Error('koneksi database gagal');
} catch (error) {
  tracker.capture(error, { service: 'api' });
  tracker.capture(error, { route: '/users' });
}

console.log(tracker.list()[0]?.occurrences); // 2
console.log(fingerprintError(new Error('koneksi database gagal')));
```

- `capture` menerima nilai apa pun yang dilempar dan menggabungkannya ke entri dengan fingerprint sama.
- `fingerprintError` / `toError` menormalkan nilai non-`Error` menjadi `Error`.
- `onCapture` menerima salinan entri setiap kali error tercatat.
- `capacity` membatasi jumlah fingerprint yang disimpan; entri terlama dibuang lebih dulu.

## Dokumentasi

- [README ekosistem](https://github.com/saipul12c/quoravel#readme)
- [Dokumentasi & arsitektur](https://github.com/saipul12c/quoravel/tree/main/docs)

## Lisensi

MIT
