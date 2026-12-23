# @quoravel/linter

Linting khusus framework Quoravel: aturan kecil dengan tingkat keparahan, dijalankan pada berkas sumber dan menghasilkan diagnostik terformat.

## Instalasi

```bash
npm install @quoravel/linter@beta
```

## Contoh

```ts
import { createLinter, formatDiagnostics } from '@quoravel/linter';

const linter = createLinter();

const diagnostics = linter.lint({
  path: 'src/UserCard.vue',
  source: 'debugger;\nconsole.log("halo");\n',
});

console.log(formatDiagnostics(diagnostics));
// 1:1 error no-debugger Pernyataan debugger harus dihapus sebelum rilis.
// 2:1 warning no-console Hindari console di kode aplikasi; gunakan logger Quoravel.

linter.hasErrors({ path: 'src/UserCard.vue', source: 'debugger;\n' }); // true
```

- `createLinter` memakai `defaultRules`; `new Linter()` memulai tanpa aturan.
- `use` menambah aturan, `lint` mengembalikan diagnostik terurut, `hasErrors` mengecek cepat.
- Aturan bawaan: `noDebuggerRule`, `noConsoleRule`, `componentFileNamingRule`, `noInlineStyleRule`.

## Dokumentasi

- [README ekosistem](https://github.com/saipul12c/quoravel#readme)
- [Dokumentasi & arsitektur](https://github.com/saipul12c/quoravel/tree/main/docs)

## Lisensi

MIT
