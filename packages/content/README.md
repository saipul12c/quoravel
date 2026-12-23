# @quoravel/content

Abstraksi manajemen konten untuk Quoravel: entri bertipe dengan siklus status (`draft`, `review`, `published`, `archived`), filter query, dan implementasi repository in-memory.

## Instalasi

```bash
npm install @quoravel/content@beta
```

## Contoh

```ts
import { InMemoryContentRepository, createContentItem, publishContent } from '@quoravel/content';

const repository = new InMemoryContentRepository();

const article = createContentItem({
  slug: 'rilis-beta',
  title: 'Rilis Beta',
  body: 'Catatan rilis paket Quoravel.',
  tags: ['rilis'],
});

await repository.save(article);
await repository.save(publishContent(article));

console.log(await repository.findBySlug('rilis-beta'));
console.log(await repository.query({ status: 'published', tag: 'rilis', limit: 10 }));
```

- `ContentItem` menyimpan slug, judul, isi, status, tag, dan stempel waktu.
- `createContentItem` memvalidasi slug dan memberi status awal `draft`.
- `publishContent` mengubah status menjadi `published` sekaligus mengisi `publishedAt`.
- `InMemoryContentRepository` mengimplementasikan `ContentRepository` untuk pengujian dan penyimpanan sementara.

## Dokumentasi

- [README ekosistem](https://github.com/saipul12c/quoravel#readme)
- [Dokumentasi & arsitektur](https://github.com/saipul12c/quoravel/tree/main/docs)

## Lisensi

MIT
