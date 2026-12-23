# @quoravel/formatter

Pemformat kode Quoravel: normalisasi akhir baris, indentasi berbasis kurung kurawal, dan pembersihan baris kosong melalui satu objek opsi.

## Instalasi

```bash
npm install @quoravel/formatter@beta
```

## Contoh

```ts
import { format, reindent } from '@quoravel/formatter';

const { code, changedLines } = format('function demo() {\nconst value = {\na: 1};\n\n\nreturn value;\n}');

// code:
// function demo() {
//   const value = {
//     a: 1
//   };
//
//   return value;
// }

reindent('if (ok) {\nrun();\n}'); // indentasi dua spasi per level
format(code, { useTabs: true, endOfLine: '\r\n', maxBlankLines: 0 });
```

- `format` mengembalikan kode final beserta jumlah baris yang berubah.
- `reindent` hanya menangani indentasi berbasis kedalaman kurung.
- `normalizeLineEndings` menyeragamkan `\n` atau `\r\n`; opsi lain diatur lewat `FormatOptions`.

## Dokumentasi

- [README ekosistem](https://github.com/saipul12c/quoravel#readme)
- [Dokumentasi & arsitektur](https://github.com/saipul12c/quoravel/tree/main/docs)

## Lisensi

MIT
