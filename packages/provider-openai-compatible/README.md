# @quoravel/provider-openai-compatible

Adapter chat completion berbasis Fetch API untuk layanan yang mengikuti format **OpenAI Chat Completions** dan streaming Server-Sent Events (SSE). Tidak memerlukan SDK vendor, tidak mengunci daftar model, dan dapat diarahkan ke endpoint cloud maupun server lokal.

## Instalasi

```bash
pnpm add @quoravel/ai-core @quoravel/provider-openai-compatible
```

## Contoh: DeepSeek

```ts
import { createProviderRegistry } from '@quoravel/ai-core';
import { createOpenAICompatibleProvider } from '@quoravel/provider-openai-compatible';

const deepseek = createOpenAICompatibleProvider({
  id: 'deepseek',
  baseURL: 'https://api.deepseek.com/v1',
  apiKey: process.env.DEEPSEEK_API_KEY,
  models: ['deepseek-chat', 'deepseek-reasoner'],
});
const ai = createProviderRegistry([deepseek]);
const answer = await ai.complete({
  model: 'deepseek-chat',
  messages: [{ role: 'user', content: 'Jelaskan machine learning.' }],
});
console.log(answer.content);
```

## Provider dan keluarga model yang dapat dihubungkan

Adapter tidak memelihara katalog model yang dibekukan. Isi `models` dengan ID yang benar-benar tersedia pada akun atau server endpoint Anda.

| Provider / ekosistem | Contoh model atau keluarga | Catatan |
| --- | --- | --- |
| OpenAI | GPT series | Gunakan API root OpenAI yang sesuai. |
| DeepSeek | DeepSeek Chat, Reasoner | API kompatibel OpenAI. |
| Alibaba Cloud | Qwen / Qwen Coder | Pilih endpoint DashScope dan region yang sesuai. |
| Moonshot AI | Kimi | Gunakan endpoint kompatibel yang disediakan layanan. |
| Zhipu AI | GLM | Periksa base URL dan model ID sesuai region/produk. |
| xAI | Grok | Gunakan endpoint API yang kompatibel. |
| Mistral AI | Mistral Large, Small, Codestral | Gunakan endpoint kompatibel yang tersedia. |
| MiniMax | MiniMax model family | Pastikan produk/endpoint mendukung format Chat Completions. |
| OpenRouter | Multi-provider model catalog | Gunakan endpoint OpenAI-compatible dan model slug yang tersedia. |
| Groq | Hosted Llama/Qwen/Mistral families | Pastikan model tersedia pada akun/region. |
| Together AI | Llama, Qwen, DeepSeek, dan model open-weight lain | Gunakan endpoint kompatibel yang tersedia. |
| Fireworks AI | Model open-weight dan hosted frontier models | Gunakan endpoint kompatibel yang tersedia. |
| Cerebras | Hosted open-weight models | Gunakan endpoint kompatibel yang tersedia. |
| Open-weight ecosystem | Meta Llama, Google Gemma, NVIDIA Nemotron, Microsoft Phi | Jalankan melalui vLLM/SGLang/LM Studio atau gateway kompatibel.
| Local serving | vLLM, SGLang, LM Studio, Ollama OpenAI-compatible | Arahkan ke server lokal dan model yang telah dimuat. |

Keluarga di atas adalah contoh target integrasi, bukan klaim bahwa semua nama model atau endpoint selalu aktif. Model baru dapat digunakan tanpa rilis adapter baru selama endpoint mengikuti kontrak request/response ini. Claude/Anthropic dan Gemini/Google memakai protokol native berbeda dan akan ditangani adapter khusus.

## Opsi

- `id`: ID provider unik pada registry.
- `baseURL`: URL absolut HTTP(S) untuk API root, misalnya `https://api.example.com/v1`.
- `apiKey`: bearer token opsional.
- `models`: daftar ID model yang didukung endpoint.
- `headers`: header tambahan opsional.
- `fetch`: transport opsional untuk proxy, testing, atau runtime khusus.

## Kapabilitas dan batasan

- Chat completion dan streaming SSE.
- Meneruskan `AbortSignal`, temperature, max tokens, dan stop sequences.
- Menormalkan token usage dan finish reason ke kontrak `@quoravel/ai-core`.
- Tool calling dan embeddings belum diaktifkan karena kontrak inti saat ini belum menyediakan payload/tool result yang diperlukan.
- Tidak melakukan retry otomatis, menyimpan API key, atau mengirim telemetri.
- Tidak membutuhkan koneksi jaringan saat package di-import.

## Keamanan

Simpan API key pada secret manager/environment variable. Gunakan HTTPS untuk layanan remote, batasi hak akses key, dan jangan memasukkan secret ke source control atau log. Untuk server lokal, batasi binding jaringan dan aksesnya sesuai kebutuhan.

## Lisensi

MIT
