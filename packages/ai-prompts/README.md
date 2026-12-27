# @quoravel/ai-prompts

Manajemen prompt modular: template placeholder, nilai default, validasi kontrak variabel, nested variable path yang aman, dan riwayat revisi prompt.

## Instalasi
```bash
npm install @quoravel/ai-prompts@beta
```

## Contoh
```ts
import { createPromptLibrary, extractVariables } from '@quoravel/ai-prompts';
const prompts = createPromptLibrary([{
  id: 'ringkas',
  template: 'Ringkas teks berikut dalam {{language}}: {{request.text}}',
  defaults: { language: 'Bahasa Indonesia' },
  variables: [{ name: 'language', type: 'string' }, { name: 'request.text', type: 'string' }],
}]);
const prompt = prompts.render('ringkas', { request: { text: 'Quoravel adalah framework TypeScript.' } });
const names = extractVariables(prompts.get('ringkas')?.template ?? '');
```

## Fitur
- `renderTemplate`: mengganti placeholder; mode `strict` (default) melempar error bila variabel tidak tersedia.
- Nested path seperti `{{request.text}}` hanya membaca properti milik objek sendiri; `constructor`, `prototype`, dan `__proto__` ditolak.
- `variables`: kontrak opsional untuk memvalidasi variabel wajib dan tipe `string`, `number`, atau `boolean`.
- `validatePromptVariables`: memeriksa kontrak variabel tanpa merender template.
- `extractVariables`: mengembalikan nama placeholder unik.
- `PromptLibrary`: menggabungkan default, mendaftarkan prompt, serta menyediakan `getRevision` dan `listRevisions`. Setiap registrasi menghasilkan revisi baru.
- Hasil `get`, `list`, dan riwayat berupa salinan agar perubahan pemanggil tidak mengubah registry.

## Dokumentasi
- [README ekosistem](https://github.com/saipul12c/quoravel#readme)
- [Dokumentasi & arsitektur](https://github.com/saipul12c/quoravel/tree/main/docs)

## Lisensi
MIT
