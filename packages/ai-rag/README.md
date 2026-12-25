# @quoravel/ai-rag

Pipeline retrieval-augmented generation (RAG) modular untuk Quoravel. Paket ini menghubungkan `@quoravel/embeddings` dengan kontrak `@quoravel/ai-vector-stores` untuk ingestion, chunking, pencarian semantik, dan penyusunan konteks.

## Instalasi

```bash
npm install @quoravel/ai-rag@beta
```

## Contoh

```ts
import { createEmbeddingService } from '@quoravel/embeddings';
import { createInMemoryVectorStore } from '@quoravel/ai-vector-stores';
import { createRagPipeline } from '@quoravel/ai-rag';

const embeddings = createEmbeddingService([{
  id: 'local-embedding',
  dimensions: 3,
  embed: async (texts) => texts.map(() => [0.1, 0.2, 0.3]),
}]);
const rag = createRagPipeline(createInMemoryVectorStore(), embeddings, {
  providerId: 'local-embedding',
  namespace: 'knowledge-base',
  chunkSize: 800,
  chunkOverlap: 120,
});

await rag.ingest([{
  id: 'getting-started',
  source: 'docs/getting-started.md',
  content: 'Dokumentasi Quoravel ...',
  metadata: { section: 'introduction' },
}]);

const matches = await rag.retrieve('Bagaimana memulai Quoravel?', { topK: 4 });
const context = rag.buildContext(matches, 6_000);

// Kirim context.text ke model/runtime pilihan aplikasi.
// Paket RAG tidak memaksa provider generatif atau API cloud tertentu.
console.log(context.text, context.sources);
```

## API utama

- `chunkText(text, options)`: pemotongan karakter deterministik dengan overlap dan preferensi batas kata.
- `createRagPipeline(store, embeddings, options)`: membuat pipeline dengan provider embedding opsional yang dipilih melalui `providerId`.
- `rag.ingest(documents, { signal })`: memvalidasi, memecah, membuat embedding, dan menyimpan chunk.
- `rag.retrieve(query, options)`: mengembalikan chunk terurut berdasarkan similarity score beserta sumber dan metadata.
- `rag.buildContext(results, maxChars)`: menyusun konteks dengan batas karakter dan penanda truncation.

## Batas tanggung jawab

Paket ini menangani retrieval dan context assembly, bukan text generation. Aplikasi dapat meneruskan konteks ke QAE/native engine atau provider model opsional. Loader file, database, reranker, dan model generatif tidak diwajibkan; aplikasi dapat memasok dokumen dan implementasi adapter sendiri.

Implementasi referensi vector store bersifat in-memory. Untuk persistence dan deployment multi-instance, gunakan adapter durable yang mengimplementasikan `VectorStore`.

## Lisensi

MIT
