# @quoravel/provider-google

Adapter native Fetch API untuk **Google Gemini generateContent** dan streaming `streamGenerateContent`. Mendukung model Gemini melalui ID yang dikonfigurasi, system instruction, token usage, AbortSignal, dan SSE tanpa SDK vendor wajib.

## Instalasi

```bash
pnpm add @quoravel/ai-core @quoravel/provider-google
```

## Contoh

```ts
import { createProviderRegistry } from '@quoravel/ai-core';
import { createGoogleGeminiProvider } from '@quoravel/provider-google';

const gemini = createGoogleGeminiProvider({
  id: 'google',
  apiKey: process.env.GOOGLE_API_KEY!,
  models: ['gemini-3.8-flash', 'gemini-4-hydrogen'],
});
const ai = createProviderRegistry([gemini]);
const result = await ai.complete({
  model: 'gemini-3.8-flash',
  messages: [{ role: 'user', content: 'Jelaskan jaringan saraf.' }],
});
console.log(result.content);
```

## Konfigurasi

- `id`: ID provider pada registry.
- `apiKey`: Google Gemini API key.
- `models`: ID model yang aktif untuk API key.
- `baseURL`: opsional, default `https://generativelanguage.googleapis.com/v1beta`.
- `fetch`: transport opsional untuk proxy/testing.

Model ID tidak dikunci. Dokumentasi Google saat ini menampilkan keluarga Gemini terbaru termasuk Gemini 3.8 Flash dan Gemini 4 Hydrogen; gunakan model ID yang tersedia untuk project/region Anda.

## Batasan

Adapter ini menggunakan Gemini Developer API `generateContent`/ `streamGenerateContent`. Vertex AI dengan Application Default Credentials dan Interactions API belum diimplementasikan pada adapter ini. Kontrak core belum membawa tool-use payload, sehingga `tools: false` dan pesan role `tool` ditolak. Gambar/audio/video dan structured output belum dipetakan ke kontrak teks inti.

## Keamanan

Simpan API key di environment/secret manager. Adapter tidak menyimpan credential atau mengirim request ketika package di-import.

## Lisensi

MIT
