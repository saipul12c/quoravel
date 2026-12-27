# @quoravel/embeddings

Abstraksi embedding lintas-provider dengan batching, deduplikasi, cache, pembatalan, validasi dimensi, dan helper vektor. Paket ini tidak mewajibkan provider cloud tertentu.

## Instalasi

```bash
npm install @quoravel/embeddings@beta
```

## Contoh

```ts
import { createEmbeddingService, cosineSimilarity } from '@quoravel/embeddings';

const embeddings = createEmbeddingService([
  {
    id: 'demo',
    modelVersion: 'local-v1',
    dimensions: 3,
    async embed(texts, { signal } = {}) {
      if (signal?.aborted) throw new Error('cancelled');
      return texts.map((text) => [text.length, text.split(' ').length, 1]);
    },
  },
], {
  maxBatchSize: 32,
  cacheTtlMs: 60_000,
});

const controller = new AbortController();
const vectors = await embeddings.embed(
  ['Quoravel AI', 'framework TypeScript'],
  'demo',
  { signal: controller.signal },
);
const score = vectors[0] ? cosineSimilarity(vectors[0], [1, 1, 1]) : 0;
```

## Cache dan provider

- Provider mengimplementasikan `id`, `dimensions`, dan `embed(texts, options?)`. `modelVersion` opsional untuk memisahkan cache saat model berubah.
- Request dibagi menjadi batch dengan batas `maxBatchSize` (default 64). Teks duplikat dalam satu request dan hasil cache tidak dikirim ulang.
- Cache in-memory bawaan memiliki TTL lima menit dan batas 500 entri. `cacheTtlMs: 0` menonaktifkan cache; `maxCacheEntries: 0` menonaktifkan cache in-memory.
- `EmbeddingCacheAdapter` dapat menghubungkan Redis/database/cache terdistribusi. Cache eksternal harus di-scope per tenant atau gunakan `cacheKey` kustom untuk isolasi.
- Cache key default mencakup provider, versi model, dan teks input. Hindari membagikan cache lintas tenant tanpa namespace.
- Provider harus menghormati `AbortSignal` agar request jaringan/komputasi dapat dihentikan.
- Hasil provider divalidasi: jumlah vektor, dimensi, dan nilai numerik finite harus cocok dengan kontrak.

## Helper vektor

- `dotProduct`, `magnitude`, `normalize`, dan `cosineSimilarity`.
- `nearestNeighbours` mengurutkan kandidat dari skor cosine tertinggi dan menerima limit integer non-negatif.
- `EmbeddingError.code` membedakan provider hilang, dimensi salah, response provider invalid, vector invalid, dan pembatalan.

## Lisensi

MIT
