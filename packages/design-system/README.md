# @quoravel/design-system

Token desain dan helper CSS custom property yang menjadi fondasi tampilan Quoravel. Paket ini framework-agnostic dan aman diimpor di browser maupun server.

## Instalasi

```bash
npm install @quoravel/design-system@beta
```

## Contoh

```ts
import { createDesignSystem, defaultTokens } from '@quoravel/design-system';

const design = createDesignSystem({
  tokens: defaultTokens,
  prefix: 'app',
});

design.token('color', 'primary'); // '#2563eb'
design.cssVar('space', 'md'); // '--app-space-md'
design.spacing(3); // 12

const dark = design.merge({
  color: { background: '#0b1120', text: '#f8fafc' },
});

const variables = dark.cssVariables();
// { '--app-color-background': '#0b1120', '--app-color-text': '#f8fafc', ... }
```

- `token` membaca nilai mentah, `cssVar` menghasilkan nama custom property.
- `merge` menggabungkan override per grup tanpa mengubah instance asli.
- `cssVariables` siap dipakai untuk inline style atau stylesheet.

## Dokumentasi

- [README ekosistem](https://github.com/saipul12c/quoravel#readme)
- [Dokumentasi & arsitektur](https://github.com/saipul12c/quoravel/tree/main/docs)

## Lisensi

MIT
