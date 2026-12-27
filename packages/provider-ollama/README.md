# @quoravel/provider-ollama

Adapter native Fetch API untuk endpoint lokal **Ollama `POST /api/chat`**. Mendukung completion, NDJSON streaming, AbortSignal, generation options, dan token usage. Tidak memerlukan API key atau SDK vendor.

## Instalasi

```bash
pnpm add @quoravel/ai-core @quoravel/provider-ollama
```

## Contoh

```ts
import { createProviderRegistry } from '@quoravel/ai-core';
import { createOllamaProvider } from '@quoravel/provider-ollama';

const local = createOllamaProvider({
  id: 'ollama',
  baseURL: 'http://127.0.0.1:11434',
  models: ['llama3.3', 'qwen3', 'deepseek-r1'],
});
const ai = createProviderRegistry([local]);
const result = await ai.complete({
  model: 'qwen3',
  messages: [{ role: 'user', content: 'Jelaskan transformer.' }],
});
console.log(result.content);
```

## Konfigurasi

- `id`: ID provider pada registry.
- `models`: model tag yang sudah tersedia pada server Ollama.
- `baseURL`: opsional, default `http://127.0.0.1:11434`.
- `headers`: header tambahan opsional.
- `fetch`: transport opsional untuk testing/proxy.

Model yang dapat digunakan mengikuti model yang sudah di-pull/tersedia pada instalasi Ollama. Contoh keluarga yang umum dipakai mencakup Llama, Gemma, Qwen, DeepSeek, Mistral, dan Phi. Model ID tidak dibekukan di adapter.

## Batasan

Adapter menggunakan native Ollama API, bukan OpenAI-compatible endpoint. Karena kontrak `@quoravel/ai-core` belum menyediakan tool schema/result, adapter mengiklankan `tools: false` walaupun Ollama sendiri memiliki dukungan tool calling pada API-nya. Embeddings ditangani oleh `@quoravel/embeddings` dan adapter embedding terpisah.

## Keamanan dan privasi

Ollama berjalan lokal secara default. Adapter hanya mengirim request ketika dipanggil; ia tidak mengunduh model, menjalankan shell, mengubah konfigurasi server, atau menyimpan prompt. Pastikan port Ollama tidak terekspos ke jaringan publik tanpa autentikasi/proxy yang sesuai.

## Lisensi

MIT
