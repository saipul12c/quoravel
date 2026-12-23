# @quoravel/diagnostics

Diagnostik runtime untuk Quoravel: catatan berlevel (`debug`, `info`, `warn`, `error`), timer bernama, dan laporan ringkas yang siap dilampirkan ke laporan bug.

## Instalasi

```bash
npm install @quoravel/diagnostics@beta
```

## Contoh

```ts
import { createDiagnostics } from '@quoravel/diagnostics';

const diagnostics = createDiagnostics({ capacity: 200 });

diagnostics.time('bootstrap');
diagnostics.info('kernel dimulai', { env: 'production' });
diagnostics.warn('konfigurasi cache kosong');
diagnostics.timeEnd('bootstrap');

const report = diagnostics.report();
console.log(report.counts); // { debug: 0, info: 1, warn: 1, error: 0 }
console.log(report.timers); // [{ label: 'bootstrap', durationMs: ... }]

console.log(diagnostics.latest(1));
```

- `debug` / `info` / `warn` / `error` mencatat entri beserta konteks.
- `time` / `timeEnd` mengukur durasi blok kode dengan label.
- `report` merangkum entri, timer selesai, dan jumlah per level.
- `capacity` membatasi jumlah entri yang disimpan.

## Dokumentasi

- [README ekosistem](https://github.com/saipul12c/quoravel#readme)
- [Dokumentasi & arsitektur](https://github.com/saipul12c/quoravel/tree/main/docs)

## Lisensi

MIT
