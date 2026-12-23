# @quoravel/ai-workflows

Orkestrasi workflow untuk pipeline AI multi-langkah: setiap step berjalan berurutan, berbagi satu konteks, dan melaporkan status serta durasinya. Step yang gagal dapat menghentikan workflow atau dilanjutkan sesuai konfigurasi.

## Instalasi

```bash
npm install @quoravel/ai-workflows@beta
```

## Contoh

```ts
import { createWorkflow } from '@quoravel/ai-workflows';

const panggilModel = async (prompt: string): Promise<string> => `Jawaban untuk: ${prompt}`;

const workflow = createWorkflow([
  {
    id: 'siapkan',
    run: (context) => {
      context.set('prompt', `Ringkas: ${String(context.input)}`);
    },
  },
  {
    id: 'panggil-model',
    run: async (context) => {
      context.set('jawaban', await panggilModel(context.require<string>('prompt')));
    },
  },
  {
    id: 'opsional',
    when: (context) => !context.has('jawaban'),
    run: () => {
      throw new Error('tidak akan berjalan');
    },
  },
]);

const result = await workflow.run('Teks panjang...');
if (!result.ok) console.error(result.steps.filter((step) => step.status === 'failed'));
console.log(result.context.get<string>('jawaban'));
```

- `ContextBag` menyediakan `set`, `get`, `require`, `has`, dan `toObject`.
- `when` melewati step tanpa menjalankannya.
- `onError: 'continue'` mencatat kegagalan tetapi melanjutkan step berikutnya.

## Dokumentasi

- [README ekosistem](https://github.com/saipul12c/quoravel#readme)
- [Dokumentasi & arsitektur](https://github.com/saipul12c/quoravel/tree/main/docs)

## Lisensi

MIT
