import { describe, expect, it } from 'vitest';
import { InMemoryVectorStore } from './index.js';

describe('InMemoryVectorStore', () => {
  it('upserts records and returns nearest neighbours in stable order', async () => {
    const store = new InMemoryVectorStore();
    await store.upsert([
      { id: 'b', vector: [0, 1], metadata: { kind: 'article' } },
      { id: 'a', vector: [1, 0], metadata: { kind: 'article' } },
      { id: 'c', vector: [-1, 0], metadata: { kind: 'note' } },
    ]);
    const results = await store.search({ vector: [1, 0], topK: 2 });
    expect(results.map(({ id, score }) => [id, score])).toEqual([['a', 1], ['b', 0]]);
  });

  it('isolates namespaces and supports metadata equality and membership filters', async () => {
    const store = new InMemoryVectorStore();
    await store.upsert([
      { id: 'one', namespace: 'tenant-a', vector: [1, 0], metadata: { type: 'doc', status: 'ready' } },
      { id: 'two', namespace: 'tenant-a', vector: [0, 1], metadata: { type: 'note', status: 'draft' } },
      { id: 'one', namespace: 'tenant-b', vector: [0, 1], metadata: { type: 'doc' } },
    ]);
    const results = await store.search({
      namespace: 'tenant-a', vector: [1, 0],
      filter: { type: ['doc', 'note'], status: 'ready' },
    });
    expect(results.map((item) => item.id)).toEqual(['one']);
    expect(await store.count()).toBe(3);
    expect(await store.count('tenant-a')).toBe(2);
    expect(await store.get('one', 'tenant-b')).toMatchObject({ namespace: 'tenant-b' });
  });

  it('validates an entire batch before mutating storage', async () => {
    const store = new InMemoryVectorStore();
    await store.upsert([{ id: 'existing', vector: [1, 0] }]);
    await expect(store.upsert([
      { id: 'valid', vector: [0, 1] }, { id: 'invalid', vector: [1, 0, 0] },
    ])).rejects.toThrow(RangeError);
    expect(await store.get('valid')).toBeUndefined();
    expect(await store.count()).toBe(1);
  });

  it('rejects malformed vectors, IDs, namespaces and limits', async () => {
    const store = new InMemoryVectorStore();
    await expect(store.upsert([{ id: '', vector: [1] }])).rejects.toThrow(TypeError);
    await expect(store.upsert([{ id: 'bad', vector: [Number.NaN] }])).rejects.toThrow(TypeError);
    await expect(store.upsert([{ id: 'empty', vector: [] }])).rejects.toThrow(TypeError);
    await expect(store.upsert([{ id: 'bad-ns', namespace: ' ', vector: [1] }])).rejects.toThrow(TypeError);
    await expect(store.search({ vector: [1], topK: 0 })).rejects.toThrow(RangeError);
    await expect(store.search({ vector: [1], minScore: 2 })).rejects.toThrow(RangeError);
    await store.upsert([{ id: 'dimension-reference', vector: [1] }]);
    await expect(store.search({ vector: [1, 2] })).rejects.toThrow(RangeError);
  });

  it('defensively copies vectors and nested metadata on write and read', async () => {
    const store = new InMemoryVectorStore();
    const vector = [1, 0];
    const metadata = { nested: { label: 'original' } };
    await store.upsert([{ id: 'safe', vector, metadata }]);
    vector[0] = 0;
    metadata.nested.label = 'changed';
    const result = await store.get('safe');
    expect(result?.vector).toEqual([1, 0]);
    expect(result?.metadata).toEqual({ nested: { label: 'original' } });
    (result?.vector as number[])[0] = 9;
    expect((await store.get('safe'))?.vector).toEqual([1, 0]);
  });

  it('deletes records and namespaces while releasing dimension constraints', async () => {
    const store = new InMemoryVectorStore();
    await store.upsert([
      { id: 'a', namespace: 'alpha', vector: [1, 0] },
      { id: 'b', namespace: 'alpha', vector: [0, 1] },
    ]);
    expect(await store.delete('a', 'alpha')).toBe(true);
    expect(await store.delete('missing', 'alpha')).toBe(false);
    expect(await store.deleteNamespace('alpha')).toBe(1);
    expect(await store.count('alpha')).toBe(0);
    await expect(store.upsert([{ id: 'new', namespace: 'alpha', vector: [1, 0, 0] }])).resolves.toBeUndefined();
  });

  it('rejects duplicate IDs in a batch and cyclic metadata', async () => {
    const store = new InMemoryVectorStore();
    await expect(store.upsert([
      { id: 'duplicate', vector: [1] }, { id: 'duplicate', vector: [1] },
    ])).rejects.toThrow(/duplikat/);
    const cyclic: Record<string, unknown> = {};
    cyclic.self = cyclic;
    await expect(store.upsert([{ id: 'cycle', vector: [1], metadata: cyclic as never }])).rejects.toThrow(/siklik/);
    expect(await store.count()).toBe(0);
  });
});
