import { describe, expect, it, vi } from 'vitest';
import { createEmbeddingService, type EmbeddingProvider } from '@quoravel/embeddings';
import { InMemoryVectorStore } from '@quoravel/ai-vector-stores';
import { chunkText, createRagPipeline } from './index.js';

function setup(options: { chunkSize?: number; chunkOverlap?: number; namespace?: string } = {}) {
  const provider: EmbeddingProvider = {
    id: 'test',
    dimensions: 2,
    embed: async (texts) => texts.map((text) => [text.includes('alpha') ? 1 : 0, text.includes('beta') ? 1 : 0]),
  };
  const embeddings = createEmbeddingService([provider], { cacheTtlMs: 0 });
  const store = new InMemoryVectorStore();
  const rag = createRagPipeline(store, embeddings, { ...options, providerId: 'test' });
  return { rag, store, embeddings };
}

describe('@quoravel/ai-rag', () => {
  it('chunks text with overlap and validates chunk configuration', () => {
    const chunks = chunkText('one two three four five six', { chunkSize: 12, chunkOverlap: 3 });
    expect(chunks.length).toBeGreaterThan(1);
    expect(chunks[0]).toContain('one');
    expect(chunks[1]).toContain('three');
    expect(() => chunkText('hello', { chunkSize: 4, chunkOverlap: 4 })).toThrow(RangeError);
    expect(chunkText('   ')).toEqual([]);
  });

  it('ingests documents, embeds chunks and retrieves relevant source metadata', async () => {
    const { rag, store } = setup({ chunkSize: 32, chunkOverlap: 4 });
    const result = await rag.ingest([
      { id: 'doc-a', source: 'guide.md', content: 'alpha architecture and design', metadata: { section: 'intro' } },
      { id: 'doc-b', source: 'notes.md', content: 'beta deployment notes' },
    ]);
    expect(result).toEqual({ documents: 2, chunks: 2 });
    expect(await store.count()).toBe(2);
    const matches = await rag.retrieve('alpha architecture');
    expect(matches[0]?.chunk.documentId).toBe('doc-a');
    expect(matches[0]?.chunk.source).toBe('guide.md');
    expect(matches[0]?.chunk.metadata).toEqual({ section: 'intro' });
  });

  it('isolates namespaces and supports document metadata filters', async () => {
    const { rag, store, embeddings } = setup({ namespace: 'tenant-a' });
    await rag.ingest([{ id: 'private', content: 'alpha private material', metadata: { access: 'private' } }]);
    const other = createRagPipeline(store, embeddings, { namespace: 'tenant-b', providerId: 'test' });
    expect(await other.retrieve('alpha')).toHaveLength(0);
    expect(await rag.retrieve('alpha', { filter: { access: 'private' } })).toHaveLength(1);
    expect(await rag.retrieve('alpha', { filter: { access: 'public' } })).toHaveLength(0);
    await expect(rag.ingest([{ id: 'reserved', content: 'alpha', metadata: { __ragCustom: true } }])).rejects.toThrow(/reserved/);
  });

  it('builds context within a character budget and reports truncation', async () => {
    const { rag } = setup();
    await rag.ingest([{ id: 'doc', source: 'manual.md', content: 'alpha content with useful details' }]);
    const context = rag.buildContext(await rag.retrieve('alpha'), 18);
    expect(context.text.length).toBeLessThanOrEqual(18);
    expect(context.text.length).toBeGreaterThan(0);
    expect(context.truncated).toBe(true);
    expect(context.sources).toEqual(['manual.md']);
  });

  it('rejects malformed documents and duplicate IDs before embedding', async () => {
    const { rag, embeddings } = setup();
    const embed = vi.spyOn(embeddings, 'embed');
    await expect(rag.ingest([{ id: 'same', content: 'alpha' }, { id: 'same', content: 'beta' }])).rejects.toThrow(/duplikat/);
    await expect(rag.ingest([{ id: '', content: 'alpha' }])).rejects.toThrow(/ID dokumen/);
    expect(embed).not.toHaveBeenCalled();
  });

  it('honors cancellation before ingestion and retrieval', async () => {
    const { rag } = setup();
    const controller = new AbortController();
    controller.abort();
    await expect(rag.ingest([{ id: 'doc', content: 'alpha' }], { signal: controller.signal })).rejects.toMatchObject({ name: 'AbortError' });
    await expect(rag.retrieve('alpha', { signal: controller.signal })).rejects.toMatchObject({ name: 'AbortError' });
  });

  it('rejects malformed vector-store RAG metadata on retrieval', async () => {
    const { rag, store } = setup();
    await store.upsert([{ id: 'bad', vector: [1, 0], metadata: { __ragContent: 'missing identity' } }]);
    await expect(rag.retrieve('alpha')).rejects.toThrow(/Metadata hasil/);
  });
});
