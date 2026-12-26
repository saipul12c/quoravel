# @quoravel/provider-anthropic

Adapter native Fetch API untuk **Anthropic Messages API**. Mendukung keluarga Claude melalui model ID yang dikonfigurasi, completion, streaming SSE, AbortSignal, dan normalisasi usage. Tidak membutuhkan SDK vendor.

## Instalasi

```bash
pnpm add @quoravel/ai-core @quoravel/provider-anthropic
```

## Contoh

```ts
import { createProviderRegistry } from '@quoravel/ai-core';
import { createAnthropicProvider } from '@quoravel/provider-anthropic';

const claude = createAnthropicProvider({
  id: 'anthropic',
  apiKey: process.env.ANTHROPIC_API_KEY!,
  models: [process.env.CLAUDE_MODEL_ID!],
});
const ai = createProviderRegistry([claude]);
const result = await ai.complete({
  model: process.env.CLAUDE_MODEL_ID!,
  messages: [{ role: 'user', content: 'Ringkas prinsip SOLID.' }],
});
console.log(result.content);
```

## Konfigurasi

- `id`: ID provider pada registry.
- `apiKey`: API key Anthropic.
- `models`: model ID yang tersedia pada akun.
- `baseURL`: opsional, default `https://api.anthropic.com`.
- `apiVersion`: opsional, default `2026-10-21`.
- `defaultMaxTokens`: opsional, default 1024 ketika `CompletionOptions.maxTokens` tidak diberikan.
- `fetch`: transport opsional untuk testing/proxy.

Model ID tidak dikunci oleh adapter. Isi `models` menggunakan ID model Claude yang saat ini tersedia pada akun dan endpoint Anthropic Anda; model baru dapat digunakan tanpa perubahan kode adapter.

## Batasan

Kontrak `@quoravel/ai-core` saat ini belum membawa skema tool-use Anthropic secara penuh. Karena itu adapter mengiklankan `tools: false` dan menolak pesan role `tool`, bukan membuang hasil tool diam-diam. Gambar, thinking blocks, dan structured output belum dipetakan ke kontrak teks inti.

## Keamanan

Simpan API key di environment/secret manager. Adapter tidak menyimpan credential, tidak mencatat request body, dan tidak mengirim data sebelum `complete()` atau `stream()` dipanggil.

## Lisensi

MIT
