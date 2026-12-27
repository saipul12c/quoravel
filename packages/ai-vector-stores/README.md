# @quoravel/ai-vector-stores

Kontrak penyimpanan vektor yang netral terhadap database/provider untuk ekosistem AI Quoravel. Paket ini menyediakan interface `VectorStore` dan implementasi referensi `InMemoryVectorStore`; adapter database lokal, self-hosted, atau cloud dapat mengimplementasikan kontrak yang sama tanpa menjadi dependency wajib.

## Instalasi

```bash
npm install @quoravel/ai-vector-stores@beta
```

## Contoh

```ts
import { createInMemoryVectorStore } from '@quoravel/ai-vector-stores';

const store = createInMemoryVectorStore();

await store.upsert([
  {
    id: 'quoravel-intro',
    namespace: 'docs',
    vector: [0.12, 0.85, 0.33],
    metadata: { source: 'guide', status: 'published' },
  },
]);

const matches = await store.search({
  namespace: 'docs',
  vector: [0.1, 0.8, 0.3],
  topK: 5,
  minScore: 0.7,
  filter: { status: 'published' },
});

console.log(matches);
```

## Kontrak adapter

Implementasikan `VectorStore` untuk menghubungkan penyimpanan pilihan:

- `upsert(records)`: insert atau replace; implementasi harus memvalidasi batch sebelum mutasi bila memungkinkan.
- `get(id, namespace?)` dan `delete(id, namespace?)`: operasi berdasarkan ID.
- `deleteNamespace(namespace)`: menghapus satu partisi logis.
- `search(options)`: similarity search dengan `topK`, `minScore`, namespace, dan filter metadata.
- `count(namespace?)`: jumlah record.

Namespace default adalah `default`. Filter metadata menggunakan equality untuk satu nilai atau membership untuk array nilai; beberapa field digabungkan dengan logika AND.

## Implementasi in-memory

- Menggunakan cosine similarity dengan skor dalam rentang -1 sampai 1.
- Dimensi vektor konsisten per namespace dan dapat berbeda antar namespace.
- Vektor dan metadata disalin ketika ditulis maupun dibaca agar perubahan pemanggil tidak mengubah isi store.
- Batch menolak ID duplikat, vektor kosong/non-finite, metadata non-JSON, referensi siklik, dan dimensi yang tidak konsisten sebelum menulis.
- Hasil diurutkan berdasarkan skor menurun; ID menjadi tie-breaker deterministik.
- Data hanya hidup di memori proses. Gunakan adapter durable untuk persistence, backup, dan workload multi-instance.

## Integrasi

Paket ini sengaja tidak mengimpor provider embedding atau database tertentu. Gunakan `@quoravel/embeddings` untuk menghasilkan vektor, lalu teruskan hasilnya ke kontrak ini. Paket RAG dapat memakai `VectorStore` tanpa mengetahui detail backend.

## Lisensi

MIT
