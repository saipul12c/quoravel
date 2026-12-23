# @quoravel/ai-prompts

Manajemen prompt untuk Quoravel: template dengan placeholder `{{variabel}}`, nilai default, ekstraksi variabel, dan library untuk mendaftarkan serta merender prompt berdasarkan id.

## Instalasi

```bash
npm install @quoravel/ai-prompts@beta
```

## Contoh

```ts
import { createPromptLibrary, extractVariables } from '@quoravel/ai-prompts';

const prompts = createPromptLibrary([
  {
    id: 'ringkas',
    template: 'Ringkas teks berikut dalam {{language}}: {{text}}',
    defaults: { language: 'Bahasa Indonesia' },
  },
]);

const prompt = prompts.render('ringkas', { text: 'Quoravel adalah framework TypeScript.' });
const variabel = extractVariables(prompts.get('ringkas')?.template ?? '');
```

- `renderTemplate` mengganti placeholder; mode `strict` (default) melempar error bila nilai kosong.
- `extractVariables` mengembalikan nama placeholder tanpa duplikat.
- `PromptLibrary.render` menggabungkan `defaults` dengan variabel yang diberikan.

## Dokumentasi

- [README ekosistem](https://github.com/saipul12c/quoravel#readme)
- [Dokumentasi & arsitektur](https://github.com/saipul12c/quoravel/tree/main/docs)

## Lisensi

MIT
