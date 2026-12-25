# @quoravel/ai-core

Abstraksi provider AI untuk Quoravel: pesan chat, opsi completion, hasil streaming, dan registry provider. Tidak ada SDK vendor yang dibundel.

## Instalasi

```bash
npm install @quoravel/ai-core@beta
```

## Provider QAE lokal

QAE (Quoravel Agent Engine) menyediakan runtime Python dan HTTP API lokal. Adapter berikut menghubungkan API tersebut ke kontrak `AIProvider` tanpa dependency vendor:

```ts
import { createProviderRegistry, QAEProvider } from '@quoravel/ai-core';

const registry = createProviderRegistry([
  new QAEProvider({
    baseUrl: process.env.QAE_BASE_URL ?? 'http://127.0.0.1:8765',
    ...(process.env.QAE_API_KEY ? { apiKey: process.env.QAE_API_KEY } : {}),
    models: ['qwen2.5:7b'],
  }),
]);

const result = await registry.complete({
  model: 'qwen2.5:7b',
  messages: [{ role: 'user', content: 'Halo QAE' }],
});
console.log(result.content);
```

Simpan `QAE_API_KEY` hanya pada environment server. Jangan mengirimkannya ke browser. Adapter saat ini mendukung completion non-streaming; streaming, tool calling, dan embeddings belum didukung. Bila server tidak mengirim statistik token, nilai usage dikembalikan sebagai nol (belum tersedia), bukan estimasi.

Lihat [panduan QAE](../../agent-engine/README.md) untuk menjalankan server Python.
