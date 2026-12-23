import { describe, expect, it } from 'vitest';
import { BackupService, checksum, createMemoryTarget, type BackupArchive, type BackupTarget } from './index.js';
const bytes = (value: string) => new TextEncoder().encode(value);
const decode = (value: Uint8Array) => new TextDecoder().decode(value);

describe('BackupService', () => {
  it('restores each source to the sink with the matching name', async () => {
    const service = new BackupService(createMemoryTarget(), () => new Date('2026-01-01T00:00:00Z'));
    const manifest = await service.create([
      { name: 'database', read: async () => bytes('db-dump') },
      { name: 'uploads', read: async () => bytes('image-bytes') },
      { name: 'config', read: async () => bytes('app-config') },
    ]);
    const restored = new Map<string, string>();
    await service.restore(manifest.id, [
      { name: 'uploads', write: async (data) => { restored.set('uploads', decode(data)); } },
      { name: 'database', write: async (data) => { restored.set('database', decode(data)); } },
      { name: 'config', write: async (data) => { restored.set('config', decode(data)); } },
    ]);
    expect(Object.fromEntries(restored)).toEqual({ database: 'db-dump', uploads: 'image-bytes', config: 'app-config' });
  });
  it('rejects duplicate or empty source names', async () => {
    const service = new BackupService(createMemoryTarget());
    await expect(service.create([
      { name: 'database', read: async () => bytes('one') },
      { name: 'database', read: async () => bytes('two') },
    ])).rejects.toThrow(/harus unik/);
    await expect(service.create([{ name: ' ', read: async () => bytes('x') }])).rejects.toThrow(/tidak boleh kosong/);
  });
  it('rejects incomplete or duplicate restore sinks before writing', async () => {
    const service = new BackupService(createMemoryTarget());
    const manifest = await service.create([
      { name: 'database', read: async () => bytes('db') },
      { name: 'uploads', read: async () => bytes('files') },
    ]);
    const write = async () => {};
    await expect(service.restore(manifest.id, [{ name: 'database', write }])).rejects.toThrow(/harus cocok/);
    await expect(service.restore(manifest.id, [
      { name: 'database', write }, { name: 'database', write },
    ])).rejects.toThrow(/unik/);
  });
  it('supports a legacy single-payload archive with one sink only', async () => {
    const archive: BackupArchive = {
      manifest: { id: 'legacy', createdAt: '2025-01-01T00:00:00.000Z', sources: ['database'], size: bytes('legacy-data').length, checksum: checksum(bytes('legacy-data')) },
      payload: bytes('legacy-data'),
    };
    const target: BackupTarget = {
      save: async () => {}, load: async () => archive, list: async () => [archive.manifest], remove: async () => {},
    };
    const service = new BackupService(target);
    let restored = '';
    await service.restore('legacy', [{ name: 'database', write: async (data) => { restored = decode(data); } }]);
    expect(restored).toBe('legacy-data');
    await expect(service.restore('legacy', [
      { name: 'database', write: async () => {} }, { name: 'uploads', write: async () => {} },
    ])).rejects.toThrow(/hanya mendukung satu sink/);
  });
  it('rejects corrupted payloads', async () => {
    const target = createMemoryTarget();
    const valid = bytes('valid');
    await target.save({
      manifest: { id: 'corrupt', createdAt: '2025-01-01T00:00:00.000Z', sources: ['database'], size: valid.length, checksum: checksum(valid) },
      payload: bytes('changed'), files: [{ name: 'database', data: bytes('changed') }],
    });
    await expect(new BackupService(target).restore('corrupt', [
      { name: 'database', write: async () => {} },
    ])).rejects.toThrow(/checksum tidak cocok/);
  });
  it('prunes oldest archives and validates retention count', async () => {
    let tick = 0;
    const service = new BackupService(createMemoryTarget(), () => new Date(1_700_000_000_000 + tick++ * 1000));
    await service.create([{ name: 'db', read: async () => bytes('1') }]);
    await service.create([{ name: 'db', read: async () => bytes('2') }]);
    const third = await service.create([{ name: 'db', read: async () => bytes('3') }]);
    expect(await service.prune(1)).toHaveLength(2);
    expect((await service.prune(0))).toEqual([third.id]);
    await expect(service.prune(-1)).rejects.toThrow(/non-negatif/);
  });
});
