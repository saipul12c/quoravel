# @quoravel/semantic-cache

Cache semantik untuk Quoravel: nilai disimpan berdasarkan kemiripan embedding, bukan hanya kunci persis. Setiap query diubah menjadi vektor, lalu entri terdekat di atas ambang skor dikembalikan sebagai hit.

## Instalasi

```bash
npm install @quoravel/semantic-cache@beta
```

## Contoh

```ts
import { createSemanticCache } from '@quoravel/semantic-cache';

const cache = createSemanticCache<string>({
  embed: (text) => text.toLowerCase().split(/\\s+/).map((word) => word.length),
  threshold: 0.85,
  ttlMs: 60_000,
  maxEntries: 100,
});

await cache.set('Apa itu Quoravel?', 'Framework TypeScript untuk aplikasi web.');
const hit = await cache.get('apa itu quoravel');
console.log(hit?.value, hit?.score, cache.stats());
```

## Perilaku dan batasan

- `embed` dapat sinkron atau asinkron. Embedding wajib berupa array angka finite, tidak kosong, dan memiliki dimensi konsisten selama cache berisi entri.
- `similarity` dapat diganti; fungsi kustom wajib mengembalikan skor finite dalam rentang 0–1. Default menggunakan cosine similarity.
- `threshold` harus finite dalam rentang 0–1.
- `ttlMs` harus finite dan non-negatif. Nilai nol membuat entri kedaluwarsa pada operasi berikutnya.
- `maxEntries` harus bilangan bulat positif. Entri tertua dibuang saat kapasitas terlampaui.
- `onEvict` dipanggil untuk eviksi kapasitas maupun TTL. Error dari observer diabaikan agar tidak menggagalkan operasi cache.
- `stats()` melaporkan hit, miss, ukuran, dan jumlah eviksi. `clear()` mengosongkan entri dan mengatur ulang dimensi embedding.

Cache ini menyimpan data di memori proses; persistence lintas proses bukan bagian dari paket ini. Pilih model embedding dan threshold sesuai domain aplikasi, karena skor semantik bukan jaminan kesetaraan makna.

## Dokumentasi

- [README ekosistem](https://github.com/saipul12c/quoravel#readme)
- [Dokumentasi & arsitektur](https://github.com/saipul12c/quoravel/tree/main/docs)

## Lisensi

MIT
