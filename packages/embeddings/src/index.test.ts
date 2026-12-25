import { describe, expect, it, vi } from 'vitest';
import { EmbeddingError, EmbeddingService, cosineSimilarity, nearestNeighbours, normalize, type EmbeddingCacheAdapter } from './index.js';

describe('embedding helpers', () => {
  it('normalizes vectors and ranks cosine similarity', () => {
    expect(normalize([3, 4])).toEqual([0.6, 0.8]);
    expect(cosineSimilarity([1, 0], [0, 1])).toBe(0);
    expect(nearestNeighbours([1, 0], [{ text: 'b', vector: [0, 1] }, { text: 'a', vector: [1, 0] }])[0]?.text).toBe('a');
    expect(() => cosineSimilarity([1], [1, 2])).toThrow(EmbeddingError);
    expect(() => cosineSimilarity([Number.NaN], [1])).toThrow(EmbeddingError);
    expect(() => nearestNeighbours([1], [], -1)).toThrow();
  });

  it('batches requests, deduplicates texts, and caches repeated embeddings', async () => {
    const embed = vi.fn(async (texts: readonly string[]) => texts.map((text) => [text.length, 1]));
    const service = new EmbeddingService({ maxBatchSize: 2 }).register({ id: 'test', dimensions: 2, embed });
    const first = await service.embed(['one', 'two', 'one', 'three']);
    expect(first).toHaveLength(4);
    expect(embed).toHaveBeenCalledTimes(2);
    expect(embed.mock.calls.map(([batch]) => batch)).toEqual([['one', 'two'], ['three']]);
    await service.embed(['one', 'three']);
    expect(embed).toHaveBeenCalledTimes(2);
  });

  it('validates provider dimensions, response count, and finite vector values', async () => {
    const wrongDimensions = new EmbeddingService().register({
      id: 'wrong-dimensions', dimensions: 3, embed: async () => [[1, 2]],
    });
    await expect(wrongDimensions.embed(['x'])).rejects.toMatchObject({ code: 'dimension-mismatch' });
    const wrongCount = new EmbeddingService().register({
      id: 'wrong-count', dimensions: 2, embed: async () => [],
    });
    await expect(wrongCount.embed(['x'])).rejects.toMatchObject({ code: 'provider-response' });
    const invalid = new EmbeddingService().register({
      id: 'invalid', dimensions: 2, embed: async () => [[1, Number.NaN]],
    });
    await expect(invalid.embed(['x'])).rejects.toMatchObject({ code: 'invalid-vector' });
  });

  it('supports an external cache adapter and model-version cache separation', async () => {
    const store = new Map<string, readonly number[]>();
    const cache: EmbeddingCacheAdapter = {
      get: async (key) => store.get(key),
      set: async (key, vector) => { store.set(key, vector); },
      clear: async () => { store.clear(); },
    };
    const embedA = vi.fn(async () => [[1, 0]]);
    const service = new EmbeddingService({ cache }).register({
      id: 'provider', modelVersion: 'v1', dimensions: 2, embed: embedA,
    });
    await service.embed(['hello']);
    await service.embed(['hello']);
    expect(embedA).toHaveBeenCalledOnce();
    service.register({ id: 'provider', modelVersion: 'v2', dimensions: 2, embed: async () => [[0, 1]] });
    await expect(service.embed(['hello'])).resolves.toEqual([[0, 1]]);
    await service.clearCache();
    expect(store.size).toBe(0);
  });

  it('passes cancellation signals to providers and rejects pre-aborted requests', async () => {
    const controller = new AbortController();
    const embed = vi.fn(async (_texts: readonly string[], options?: { signal?: AbortSignal }) => {
      expect(options?.signal).toBe(controller.signal);
      return [[1, 0]];
    });
    const service = new EmbeddingService().register({ id: 'test', dimensions: 2, embed });
    await service.embed(['hello'], undefined, { signal: controller.signal });
    controller.abort();
    await expect(service.embed(['again'], undefined, { signal: controller.signal }))
      .rejects.toMatchObject({ code: 'aborted' });
  });

  it('validates provider definitions and batch settings', () => {
    expect(() => new EmbeddingService({ maxBatchSize: 0 })).toThrow();
    expect(() => new EmbeddingService().register({ id: '', dimensions: 2, embed: async () => [] })).toThrow();
    const service = new EmbeddingService().register({ id: 'present', dimensions: 2, embed: async () => [[1, 0]] });
    expect(service.unregister('present')).toBe(true);
    expect(service.unregister('present')).toBe(false);
  });
});
