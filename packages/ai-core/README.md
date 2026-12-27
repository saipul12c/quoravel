# @quoravel/ai-core

Abstraksi provider AI untuk Quoravel: pesan chat, opsi completion, hasil streaming, dan registry yang mengarahkan permintaan ke provider pemilik model. Tidak ada SDK vendor yang dibundel; provider cukup berupa objek yang disediakan aplikasi.

## Instalasi

```bash
npm install @quoravel/ai-core@beta
```

## Contoh

```ts
import { createProviderRegistry } from '@quoravel/ai-core';

const registry = createProviderRegistry([
  {
    id: 'demo',
    models: ['demo-small'],
    capabilities: { streaming: false, tools: false, embeddings: false },
    async complete({ model, messages }) {
      const last = messages[messages.length - 1];
      return {
        model,
        content: `Echo: ${last?.content ?? ''}`,
        usage: { inputTokens: 0, outputTokens: 0 },
        finishReason: 'stop',
      };
    },
  },
]);

const result = await registry.complete({
  model: 'demo-small',
  messages: [{ role: 'user', content: 'Halo' }],
});
```

- `AIProvider` mendefinisikan `complete` wajib dan `stream` opsional.
- `ProviderRegistry.resolve` memilih provider pertama yang mencantumkan model.
- `AIError` membawa kode `no-provider`, `unsupported`, atau `provider-failed`.

## Dokumentasi

- [README ekosistem](https://github.com/saipul12c/quoravel#readme)
- [Dokumentasi & arsitektur](https://github.com/saipul12c/quoravel/tree/main/docs)

## Lisensi

MIT
