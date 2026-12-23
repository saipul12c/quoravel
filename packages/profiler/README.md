# @quoravel/profiler

Profiling aplikasi Quoravel: span bernama yang mendukung nesting, statistik agregat per nama, dan laporan yang mudah diserialisasi.

## Instalasi

```bash
npm install @quoravel/profiler@beta
```

## Contoh

```ts
import { createProfiler, formatReport } from '@quoravel/profiler';

const profiler = createProfiler();

profiler.start('render');
profiler.start('fetch-users');
// ... kerja sinkron ...
profiler.stop('fetch-users');
profiler.stop('render');

await profiler.measure('cache-warmup', async () => {
  // ... kerja asinkron ...
});

console.log(formatReport(profiler.report()));
// total 42.10ms
// render                     1x total=30.00ms mean=30.00ms max=30.00ms
// cache-warmup               1x total=12.10ms mean=12.10ms max=12.10ms
```

- `start` / `stop` membuka dan menutup span; `stop` tanpa nama menutup span terakhir.
- `measure` membungkus tugas sinkron maupun asinkron dan selalu menutup span.
- `stats` mengembalikan `count`, `total`, `min`, `max`, dan `mean` per span; `report` menambahkan total waktu.
- `ProfilerOptions.now` dapat diisi jam palsu saat pengujian.

## Dokumentasi

- [README ekosistem](https://github.com/saipul12c/quoravel#readme)
- [Dokumentasi & arsitektur](https://github.com/saipul12c/quoravel/tree/main/docs)

## Lisensi

MIT
