# @quoravel/ai-models

Registry metadata model AI yang tidak terikat provider: batas konteks, batas output, kapabilitas, dan harga token. Paket ini membantu pemilihan model dan estimasi biaya; eksekusi request tetap menjadi tanggung jawab `@quoravel/ai-core` dan adapter provider.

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
const termurah = models.cheapest(
  { inputTokens: 10_000, outputTokens: 2_000 },
  { capability: 'chat' },
);
```

## Kontrak dan validasi

- `register` memvalidasi identitas provider/model, ukuran konteks, batas output, daftar kapabilitas, dan harga.
- `maxOutputTokens` harus positif dan tidak boleh melebihi `contextWindow`.
- Harga dinyatakan dalam USD per satu juta token dan harus finite serta non-negatif.
- `list` memfilter berdasarkan provider, kapabilitas, atau ukuran konteks minimum.
- `supports` memeriksa satu kapabilitas; `cheapest` mengabaikan model yang tidak memiliki informasi harga.
- Jumlah token pada estimasi harus berupa bilangan bulat aman non-negatif.
- Data yang masuk dan metadata yang dikembalikan registry disalin secara defensif agar pemanggil tidak dapat mengubah isi registry dari luar.
- `estimateCost` mengembalikan `undefined` bila harga tidak diketahui dan menolak input/hasil biaya yang tidak valid.

Kapabilitas yang didukung: `chat`, `completion`, `tools`, `vision`, `embedding`, dan `reasoning`.

## Batas tanggung jawab

Paket ini hanya menyimpan metadata dan tidak menghubungi provider, memuat model, atau mengeksekusi inference. Provider cloud maupun lokal tetap opsional.

## Dokumentasi

- [README ekosistem](https://github.com/saipul12c/quoravel#readme)
- [Dokumentasi & arsitektur](https://github.com/saipul12c/quoravel/tree/main/docs)

## Lisensi

MIT
