# @quoravel/ai-tools

Definisi dan eksekusi tool untuk function calling: deskripsikan parameter ke model, lalu jalankan handler dengan argumen yang telah divalidasi. Hasil pemanggilan dikembalikan dalam bentuk terstruktur.

## Instalasi

```bash
npm install @quoravel/ai-tools@beta
```

## Contoh

```ts
import { createToolRegistry, defineTool } from '@quoravel/ai-tools';

const tools = createToolRegistry([
  defineTool({
    name: 'hitung',
    description: 'Menjumlahkan dua angka',
    parameters: {
      a: { type: 'number', description: 'Angka pertama', required: true },
      b: { type: 'number', description: 'Angka kedua', required: true },
    },
    handler: ({ a, b }) => Number(a) + Number(b),
  }),
]);

const specs = tools.specs(); // kirim ke model sebagai daftar tool
const result = await tools.execute({ id: 'call-1', name: 'hitung', arguments: { a: 2, b: 3 } });
```

- `specs` menghasilkan deskripsi JSON-schema sederhana untuk model.
- `execute` memeriksa keberadaan tool dan argumen wajib sebelum memanggil handler.
- Error handler ditangkap dan dikembalikan sebagai `ToolResult` dengan `ok: false`.

## Dokumentasi

- [README ekosistem](https://github.com/saipul12c/quoravel#readme)
- [Dokumentasi & arsitektur](https://github.com/saipul12c/quoravel/tree/main/docs)

## Lisensi

MIT
