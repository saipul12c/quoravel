# @quoravel/semantic-cache

Cache semantik untuk Quoravel: nilai disimpan berdasarkan makna kueri, bukan kunci persis. Setiap kueri diubah menjadi vektor, lalu entri terdekat di atas ambang kemiripan dikembalikan sebagai hit.

## Instalasi

```bash
npm install @quoravel/semantic-cache@beta
```

## Contoh

```ts
import { createSemanticCache } from '@quoravel/semantic-cache';

const cache = createSemanticCache<string>({
  embed: (text) => text.toLowerCase().split(/\s+/).map((word) => word.length),
  threshold: 0.85,
  ttlMs: 60_000,
  maxEntries: 100,
});

await cache.set('Apa itu Quoravel?', 'Framework TypeScript untuk aplikasi web.');

const hit = await cache.get('apa itu quoravel');
console.log(hit?.value, hit?.score, cache.stats());
```

- `embed` dapat sinkron atau asinkron; `similarity` dapat diganti (default kosinus).
- `threshold` membatasi skor minimum agar dianggap hit.
- `ttlMs` dan `maxEntries` mengatur kedaluwarsa serta kapasitas; `onEvict` dipanggil saat entri dibuang.
- `stats()` melaporkan hit, miss, ukuran, dan jumlah eviksi.

## Dokumentasi

- [README ekosistem](https://github.com/saipul12c/quoravel#readme)
- [Dokumentasi & arsitektur](https://github.com/saipul12c/quoravel/tree/main/docs)

## Lisensi

MIT
