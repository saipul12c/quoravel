# @quoravel/transform

Transformasi kode Quoravel: menyusun aturan kecil yang murni untuk menulis ulang sumber dan melaporkan perubahan yang terjadi.

## Instalasi

```bash
npm install @quoravel/transform@beta
```

## Contoh

```ts
import { applyTransforms, prependHeader, replaceAll, stripComments } from '@quoravel/transform';

const { source, changes } = applyTransforms(
  { path: 'src/app.ts', source: '// catatan\nconst value = 1; // inline\n' },
  [stripComments(), replaceAll('value', 'total'), prependHeader('/* generated */')],
);

// source === '/* generated */\n\n\nconst total = 1; \n'
// changes === [
//   { rule: 'strip-comments', edits: 1 },
//   { rule: 'replace-all', edits: 1 },
//   { rule: 'prepend-header', edits: 1 },
// ]
```

- `defineRule` membuat aturan dari fungsi `apply`.
- `applyTransforms` menjalankan aturan berurutan dan mencatat yang benar-benar mengubah sumber.
- Aturan bawaan: `stripComments`, `replaceAll`, `normalizeWhitespace`, dan `prependHeader`.

## Dokumentasi

- [README ekosistem](https://github.com/saipul12c/quoravel#readme)
- [Dokumentasi & arsitektur](https://github.com/saipul12c/quoravel/tree/main/docs)

## Lisensi

MIT
