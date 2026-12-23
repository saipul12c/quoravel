# @quoravel/telemetry

Koleksi telemetri in-memory untuk Quoravel: counter, gauge, dan histogram dengan atribut, ringkasan statistik, serta kapasitas penyimpanan yang dapat dibatasi.

## Instalasi

```bash
npm install @quoravel/telemetry@beta
```

## Contoh

```ts
import { createTelemetry } from '@quoravel/telemetry';

const telemetry = createTelemetry({ onRecord: (record) => console.log(record.name, record.value) });

telemetry.counter('http.requests', 1, { route: '/users', method: 'GET' });
telemetry.gauge('queue.depth', 12);
telemetry.histogram('db.latency', 42.5);
telemetry.histogram('db.latency', 17.5);

console.log(telemetry.summarize('db.latency')); // { count: 2, sum: 60, min: 17.5, max: 42.5, mean: 30 }
console.log(telemetry.snapshot());
```

- `counter`, `gauge`, dan `histogram` mencatat metrik beserta atributnya.
- `summarize` menghitung agregat histogram; `gaugeValue` mengambil nilai gauge terakhir.
- `onRecord` meneruskan setiap metrik ke sink (misalnya collector eksternal).
- `capacity` membatasi jumlah record yang disimpan di memori.

## Dokumentasi

- [README ekosistem](https://github.com/saipul12c/quoravel#readme)
- [Dokumentasi & arsitektur](https://github.com/saipul12c/quoravel/tree/main/docs)

## Lisensi

MIT
