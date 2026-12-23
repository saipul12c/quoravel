import { describe, expect, it } from 'vitest';
import { createMemory } from './index.js';

describe('InMemoryMemory defensive snapshots', () => {
  it('isolates metadata and entry mutations from the store', () => {
    const memory = createMemory();
    const metadata = { source: { label: 'original' }, tags: ['one'] };
    const added = memory.add({ role: 'user', content: 'hello world', metadata });
    (metadata.source as { label: string }).label = 'input-mutated';
    (added.metadata!.source as { label: string }).label = 'return-mutated';

    const loaded = memory.get(added.id)!;
    expect((loaded.metadata!.source as { label: string }).label).toBe('original');
    loaded.content = 'mutated';
    loaded.metadata!.tags as string[];
    (loaded.metadata!.tags as string[]).push('two');

    expect(memory.all()[0]!.content).toBe('hello world');
    expect(memory.all()[0]!.metadata!.tags).toEqual(['one']);
  });

  it('validates capacity, search limits and score values', () => {
    expect(() => createMemory(1.5)).toThrow(/bilangan bulat positif/);
    const memory = createMemory();
    expect(() => memory.search('hello', { limit: -1 })).toThrow(/Limit pencarian/);
    expect(() => memory.search('hello', { minScore: Number.NaN })).toThrow(/MinScore/);
  });
});
