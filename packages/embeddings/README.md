# @quoravel/embeddings

Abstraksi pembuatan embedding untuk Quoravel beserta helper vektor: kemiripan kosinus, normalisasi, dot product, dan pencarian tetangga terdekat. Provider cukup berupa objek yang menyediakan fungsi `embed`.

## Instalasi

```bash
npm install @quoravel/embeddings@beta
```

## Contoh

```ts
import { cosineSimilarity, createEmbeddingService, nearestNeighbours } from '@quoravel/embeddings';

const embeddings = createEmbeddingService([
  {
    id: 'demo',
    dimensions: 3,
    async embed(texts) {
      return texts.map((text) => [text.length, text.split(' ').length, 1]);
    },
  },
]);

const vectors = await embeddings.embed(['Quoravel AI', 'framework TypeScript']);
const first = vectors[0];
const score = first ? cosineSimilarity(first, [1, 1, 1]) : 0;

const matches = nearestNeighbours([1, 1, 1], [
  { text: 'contoh dekat', vector: [1, 0.9, 1] },
  { text: 'contoh jauh', vector: [0, 1, 0] },
]);
```

- `EmbeddingProvider` hanya membutuhkan `id`, `dimensions`, dan `embed`.
- `cosineSimilarity` dan `dotProduct` memvalidasi kesamaan dimensi.
- `nearestNeighbours` mengurutkan kandidat berdasarkan skor tertinggi.

## Dokumentasi

- [README ekosistem](https://github.com/saipul12c/quoravel#readme)
- [Dokumentasi & arsitektur](https://github.com/saipul12c/quoravel/tree/main/docs)

## Lisensi

MIT
