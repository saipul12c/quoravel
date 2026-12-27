# @quoravel/ai-memory

Manajemen memori percakapan untuk Quoravel: penyimpanan entri dengan peran, tingkat kepentingan, metadata, pencarian berbasis kata kunci, dan kapasitas terbatas. Implementasikan `MemoryStore` untuk memakai database atau vector store lain.

## Instalasi

```bash
npm install @quoravel/ai-memory@beta
```

## Contoh

```ts
import { createMemory } from '@quoravel/ai-memory';

const memory = createMemory(50);

memory.add({ role: 'user', content: 'Nama saya Sari dan saya suka kopi.' });
memory.add({ role: 'assistant', content: 'Halo Sari, senang bertemu!' });
memory.add({ role: 'user', content: 'Saya sedang belajar TypeScript.', importance: 0.8 });

const relevan = memory.search('kopi', { limit: 3 });
for (const { entry, score } of relevan) {
  console.log(score.toFixed(2), entry.role, entry.content);
}
```

- Skor pencarian menggabungkan kemiripan kata kunci (70%) dengan `importance` (30%).
- `search` mendukung `limit`, `minScore`, dan filter `role`.
- Saat kapasitas terlampaui, entri berprioritas terendah dibuang lebih dulu.

## Dokumentasi

- [README ekosistem](https://github.com/saipul12c/quoravel#readme)
- [Dokumentasi & arsitektur](https://github.com/saipul12c/quoravel/tree/main/docs)

## Lisensi

MIT
