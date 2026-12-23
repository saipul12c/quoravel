# @quoravel/theme

Manajemen tema untuk Quoravel: registry tema, resolusi mode `light`/`dark`/`system`, dan output CSS custom property. Framework-agnostic dan aman diimpor di server.

## Instalasi

```bash
npm install @quoravel/theme@beta
```

## Contoh

```ts
import { ThemeManager } from '@quoravel/theme';

const themes = new ThemeManager({
  themes: [
    { name: 'light', mode: 'light', tokens: { background: '#ffffff', text: '#111827' } },
    { name: 'dark', mode: 'dark', tokens: { background: '#0b1120', text: '#f8fafc' } },
  ],
});

const unsubscribe = themes.subscribe(({ theme, resolved }) => {
  console.log('tema aktif', theme.name, resolved);
});

themes.setPrefersDark(true); // mode system kini memilih tema gelap
themes.setMode('dark');
themes.activate('light'); // mode mengikuti tema yang diaktifkan

const variables = themes.cssVariables();
// { '--qv-background': '#ffffff', '--qv-text': '#111827' }

unsubscribe();
```

- `setMode('system')` mengikuti `setPrefersDark`.
- `activate` memilih tema terdaftar dan menyelaraskan mode.
- `subscribe` mengembalikan fungsi untuk berhenti mendengarkan.

## Dokumentasi

- [README ekosistem](https://github.com/saipul12c/quoravel#readme)
- [Dokumentasi & arsitektur](https://github.com/saipul12c/quoravel/tree/main/docs)

## Lisensi

MIT
