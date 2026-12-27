import { mkdtemp, mkdir, readFile, readdir, rm, unlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  createMemory,
  createMemoryFromPersistence,
  exportMemory,
  importMemory,
  type MemoryEntry,
  type MemoryPersistenceAdapter,
} from './index.js';

describe('InMemoryMemory', () => {
  it('isolates metadata, tags, scope and entry mutations', () => {
    const memory = createMemory();
    const metadata = { source: { label: 'original' } };
    const tags = ['important'];
    const scope = { tenantId: 'tenant-a', userId: 'user-a' };
    const added = memory.add({ role: 'user', content: 'hello world', metadata, tags, scope });
    metadata.source.label = 'changed';
    tags.push('changed');
    scope.userId = 'user-b';
    (added.metadata!.source as { label: string }).label = 'returned';
    expect(memory.get(added.id)?.metadata?.source).toEqual({ label: 'original' });
    expect(memory.get(added.id)?.tags).toEqual(['important']);
    expect(memory.search('hello', { scope: { tenantId: 'tenant-a', userId: 'user-a' } })).toHaveLength(1);
    expect(memory.search('hello', { scope: { tenantId: 'tenant-a', userId: 'user-b' } })).toHaveLength(0);
  });

  it('filters by tags and role without crossing scopes', () => {
    const memory = createMemory();
    memory.add({ role: 'user', content: 'project quoravel notes', tags: ['project'], scope: { agentId: 'a' } });
    memory.add({ role: 'assistant', content: 'project quoravel answer', tags: ['answer'], scope: { agentId: 'b' } });
    expect(memory.search('project', { role: 'user', tags: ['project'], scope: { agentId: 'a' } })).toHaveLength(1);
    expect(memory.search('project', { scope: { agentId: 'a' }, tags: ['answer'] })).toHaveLength(0);
  });

  it('expires entries and validates TTL', () => {
    const memory = createMemory();
    const expired = memory.add({ role: 'user', content: 'temporary note', expiresAt: Date.now() - 1 });
    memory.add({ role: 'user', content: 'short note', ttlMs: 60_000 });
    expect(memory.search('temporary')).toHaveLength(0);
    expect(memory.get(expired.id)).toBeUndefined();
    expect(() => memory.add({ role: 'user', content: 'bad ttl', ttlMs: 0 })).toThrow(/TTL/);
    expect(() => memory.add({ role: 'user', content: 'ambiguous ttl', ttlMs: 1, expiresAt: Date.now() + 1 })).toThrow(/ttlMs/);
  });

  it('exports and imports portable snapshots', () => {
    const memory = createMemory();
    memory.add({ role: 'assistant', content: 'durable note', tags: ['saved'], scope: { tenantId: 't1' } });
    const restored = importMemory(JSON.parse(JSON.stringify(exportMemory(memory))));
    expect(restored.search('durable', { tags: ['saved'], scope: { tenantId: 't1' } })).toHaveLength(1);
    expect(() => importMemory({ version: 2, entries: [] })).toThrow(/snapshot/);
    expect(() => importMemory({ version: 1, entries: [{ id: 'x' }] })).toThrow(/tidak valid/);
  });

  it('restores through a persistence adapter and rejects duplicate IDs', async () => {
    const entries: MemoryEntry[] = [{ id: 'mem-8', role: 'user', content: 'persisted memory', createdAt: Date.now(), importance: 0.7 }];
    const adapter: MemoryPersistenceAdapter = {
      load: async () => entries,
      save: async () => undefined,
      remove: async () => undefined,
      clear: async () => undefined,
    };
    const restored = await createMemoryFromPersistence(adapter);
    expect(restored.search('persisted')).toHaveLength(1);
    expect(restored.add({ role: 'user', content: 'new entry' }).id).toBe('mem-9');
    await expect(createMemoryFromPersistence({ ...adapter, load: async () => [entries[0]!, entries[0]!] })).rejects.toThrow(/duplikat/);
  });

  it('validates capacity, search limits and score values', () => {
    expect(() => createMemory(1.5)).toThrow(/bilangan bulat positif/);
    const memory = createMemory();
    expect(() => memory.search('hello', { limit: -1 })).toThrow(/Limit pencarian/);
    expect(() => memory.search('hello', { minScore: Number.NaN })).toThrow(/MinScore/);
  });

  it('persists, reloads, removes and clears memory through real filesystem storage', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'quoravel-ai-memory-'));
    const adapter: MemoryPersistenceAdapter = {
      load: async () => {
        await mkdir(directory, { recursive: true });
        const files = (await readdir(directory)).filter((file) => file.endsWith('.json'));
        return Promise.all(files.map(async (file) =>
          JSON.parse(await readFile(join(directory, file), 'utf8')) as MemoryEntry));
      },
      save: async (entry) => {
        await mkdir(directory, { recursive: true });
        await writeFile(join(directory, encodeURIComponent(entry.id) + '.json'), JSON.stringify(entry), 'utf8');
      },
      remove: async (id) => {
        try { await unlink(join(directory, encodeURIComponent(id) + '.json')); }
        catch (error) {
          if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
        }
      },
      clear: async () => {
        await mkdir(directory, { recursive: true });
        await Promise.all((await readdir(directory)).map((file) => unlink(join(directory, file))));
      },
    };

    try {
      const memory = createMemory();
      const entry = memory.add({
        role: 'user',
        content: 'filesystem persisted memory',
        tags: ['integration'],
        scope: { tenantId: 'tenant-real' },
      });
      await adapter.save(entry);

      const restored = await createMemoryFromPersistence(adapter);
      expect(restored.search('filesystem', {
        tags: ['integration'],
        scope: { tenantId: 'tenant-real' },
      })).toHaveLength(1);

      await adapter.remove(entry.id);
      expect((await createMemoryFromPersistence(adapter)).all()).toHaveLength(0);

      await adapter.save(entry);
      await adapter.clear();
      expect((await createMemoryFromPersistence(adapter)).all()).toHaveLength(0);
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  });

});
