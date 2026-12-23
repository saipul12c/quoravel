# @quoravel/compiler

Utilitas kompilasi Quoravel: tokenizer, parser rekursif-turun, dan kumpulan diagnostik untuk bahasa ekspresi kecil tanpa dependensi.

## Instalasi

```bash
npm install @quoravel/compiler@beta
```

## Contoh

```ts
import { compile, evaluate, formatDiagnostics } from '@quoravel/compiler';

const { ast, diagnostics } = compile('harga * 2 + 1');

if (ast) {
  const total = evaluate(ast, { harga: 20 }); // 41
  console.log(total);
} else {
  console.error(formatDiagnostics(diagnostics));
}

const invalid = compile('1 +');
// invalid.ast === null
// invalid.diagnostics[0].message === 'Ekspresi di kanan operator tidak lengkap.'
```

- `tokenize` memecah sumber menjadi token dengan posisi karakter.
- `compile` menghasilkan AST `ExpressionNode` atau `null` beserta diagnostik.
- `evaluate` menghitung AST dengan scope identifier numerik.
- `formatDiagnostics` merapikan diagnostik menjadi teks yang mudah dibaca.

## Dokumentasi

- [README ekosistem](https://github.com/saipul12c/quoravel#readme)
- [Dokumentasi & arsitektur](https://github.com/saipul12c/quoravel/tree/main/docs)

## Lisensi

MIT
