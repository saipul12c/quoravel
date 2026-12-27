# @quoravel/ai-models

Registry metadata model AI untuk Quoravel: batas konteks, harga per token, dan kapabilitas. Dipakai untuk memilih model, memfilter berdasarkan kemampuan, dan memperkirakan biaya sebelum permintaan dikirim ke provider.

## Instalasi

```bash
npm install @quoravel/ai-models@beta
```

## Contoh

```ts
import { createModelRegistry, estimateCost } from '@quoravel/ai-models';

const models = createModelRegistry([
  {
    id: 'demo-small',
    provider: 'demo',
    contextWindow: 8_000,
    maxOutputTokens: 2_000,
    capabilities: ['chat', 'tools'],
    pricing: { inputPerMillion: 0.5, outputPerMillion: 1.5 },
  },
]);

const model = models.require('demo-small');
const biaya = estimateCost(model, { inputTokens: 10_000, outputTokens: 2_000 });
const termurah = models.cheapest({ inputTokens: 10_000, outputTokens: 2_000 }, { capability: 'chat' });
```

- `register` memvalidasi id dan `contextWindow`.
- `list` memfilter berdasarkan provider, kapabilitas, atau ukuran konteks minimum.
- `supports` mengecek satu kapabilitas model.
- `estimateCost` mengembalikan `undefined` bila harga model tidak tersedia.

## Dokumentasi

- [README ekosistem](https://github.com/saipul12c/quoravel#readme)
- [Dokumentasi & arsitektur](https://github.com/saipul12c/quoravel/tree/main/docs)

## Lisensi

MIT
