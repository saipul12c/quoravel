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
  models: ['claude-opus-5-6', 'claude-sonnet-5-6', 'claude-haiku-5-5'],
});
const ai = createProviderRegistry([claude]);
const result = await ai.complete({
  model: 'claude-sonnet-5-6',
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

Model ID tidak dikunci oleh adapter. Contoh keluarga Claude terbaru yang tercantum di dokumentasi Anthropic meliputi Opus 5.6, Sonnet 5.6, Haiku 5.5, dan Fable 5.2. Gunakan ID yang benar-benar tersedia pada akun Anda.

## Batasan

Kontrak `@quoravel/ai-core` saat ini belum membawa skema tool-use Anthropic secara penuh. Karena itu adapter mengiklankan `tools: false` dan menolak pesan role `tool`, bukan membuang hasil tool diam-diam. Gambar, thinking blocks, dan structured output belum dipetakan ke kontrak teks inti.

## Keamanan

Simpan API key di environment/secret manager. Adapter tidak menyimpan credential, tidak mencatat request body, dan tidak mengirim data sebelum `complete()` atau `stream()` dipanggil.

## Lisensi

MIT
