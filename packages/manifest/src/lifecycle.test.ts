import { describe, expect, it } from 'vitest';
import {
  installComponentTransaction,
  installComponentsTransaction,
  normalizeOwnedPath,
  uninstallComponentTransaction,
  updateComponentTransaction,
  validateOwnershipRegistry,
  type LifecycleFilePort,
  type OwnershipRegistry,
} from './lifecycle.js';

function memoryPort(initial: Record<string, string> = {}, failOnWrite = 3) {
  const files = new Map(Object.entries(initial));
  let writes = 0;
  const port: LifecycleFilePort = {
    read: async (path) => files.get(path) ?? null,
    writeAtomic: async (path, content) => {
      writes += 1;
      if (writes === failOnWrite) throw new Error('simulated disk failure');
      files.set(path, content);
    },
    remove: async (path) => { files.delete(path); },
  };
  return { port, files };
}
const hash = async (content: string) => `sha256:${content}`;
const empty: OwnershipRegistry = { version: 1, components: [], files: [] };

describe('transactional component lifecycle', () => {
  it('installs a dependency-ordered component batch and shares identical files', async () => {
    const { port, files } = memoryPort({}, Number.POSITIVE_INFINITY);
    const result = await installComponentsTransaction(port, hash, {
      registry: empty,
      components: [
        { component: { id: 'base', version: '1.0.0' }, files: [{ path: 'src/shared.ts', content: 'shared' }] },
        { component: { id: 'feature', version: '1.0.0' }, files: [{ path: 'src/shared.ts', content: 'shared' }, { path: 'src/feature.ts', content: 'feature' }] },
      ],
    });
    expect(result.registry.components.map((component) => component.id)).toEqual(['base', 'feature']);
    expect(result.registry.files.find((file) => file.path === 'src/shared.ts')?.owners).toEqual(['base', 'feature']);
    expect(files.get('src/feature.ts')).toBe('feature');
    expect(JSON.parse(files.get('.quoravel/components.json') ?? '{}')).toEqual(result.registry);
  });

  it('rolls back every earlier component when a later batch commit fails', async () => {
    const { port, files } = memoryPort({ '.quoravel/components.json': 'original-registry' }, 4);
    await expect(installComponentsTransaction(port, hash, {
      registry: empty,
      components: [
        { component: { id: 'base', version: '1.0.0' }, files: [{ path: 'src/base.ts', content: 'base' }] },
        { component: { id: 'feature', version: '1.0.0' }, files: [{ path: 'src/feature.ts', content: 'feature' }] },
      ],
    })).rejects.toThrow('simulated disk failure');
    expect(files.has('src/base.ts')).toBe(false);
    expect(files.has('src/feature.ts')).toBe(false);
    expect(files.get('.quoravel/components.json')).toBe('original-registry');
  });

  it('rejects duplicate batch component IDs before writing files', async () => {
    const { port, files } = memoryPort({}, Number.POSITIVE_INFINITY);
    await expect(installComponentsTransaction(port, hash, {
      registry: empty,
      components: [
        { component: { id: 'same', version: '1.0.0' }, files: [{ path: 'src/one.ts', content: 'one' }] },
        { component: { id: 'same', version: '1.0.0' }, files: [{ path: 'src/two.ts', content: 'two' }] },
      ],
    })).rejects.toThrow('duplikat');
    expect(files.size).toBe(0);
  });

  it('normalizes safe relative paths and rejects traversal/absolute paths', () => {
    expect(normalizeOwnedPath('src\\routes\\index.ts')).toBe('src/routes/index.ts');
    expect(() => normalizeOwnedPath('../outside')).toThrow();
    expect(() => normalizeOwnedPath('/etc/passwd')).toThrow();
    expect(() => normalizeOwnedPath('.quoravel/components.json')).toThrow();
    expect(() => normalizeOwnedPath('.quoravel/lifecycle.lock/owner.json')).toThrow();
  });

  it('validates registry ownership references and unique paths', () => {
    expect(validateOwnershipRegistry(empty)).toEqual(empty);
    expect(() => validateOwnershipRegistry({
      version: 1, components: [{ id: 'web', version: '1.0.0' }],
      files: [{ path: 'src/a.ts', owners: ['missing'], generatedHash: 'x' }],
    })).toThrow();
  });

  it('normalizes capability ordering when installing through the lifecycle API', async () => {
    const { port } = memoryPort({}, Number.POSITIVE_INFINITY);
    const result = await installComponentTransaction(port, hash, {
      component: { id: 'storage', version: '1.0.0', provides: ['storage.local', 'storage.driver'] },
      files: [{ path: 'src/storage.ts', content: 'storage' }],
      registry: empty,
    });
    expect(result.registry.components[0]?.provides).toEqual(['storage.driver', 'storage.local']);
  });

  it('rejects malformed and duplicate capability metadata before writing component files', async () => {
    for (const provides of [['Storage.Driver'], ['storage.driver', 'storage.driver']]) {
      const { port, files } = memoryPort({}, Number.POSITIVE_INFINITY);
      await expect(installComponentTransaction(port, hash, {
        component: { id: 'invalid-storage', version: '1.0.0', provides },
        files: [{ path: 'src/storage.ts', content: 'storage' }],
        registry: empty,
      })).rejects.toThrow('Daftar komponen');
      expect(files.has('src/storage.ts')).toBe(false);
    }
  });

  it('installs files and records ownership atomically', async () => {
    const { port, files } = memoryPort();
    const result = await installComponentTransaction(port, hash, {
      component: { id: 'web', version: '1.0.0' }, files: [{ path: 'src/web.ts', content: 'export {}' }], registry: empty,
    });
    expect(files.get('src/web.ts')).toBe('export {}');
    expect(result.registry.files[0]?.owners).toEqual(['web']);
    expect(JSON.parse(files.get('.quoravel/components.json') ?? '{}')).toEqual(result.registry);
  });

  it('preserves matching shared files and reference-counts their owners', async () => {
    const first = await installComponentTransaction(memoryPort().port, hash, {
      component: { id: 'base', version: '1.0.0' }, files: [{ path: 'src/shared.ts', content: 'same' }], registry: empty,
    });
    const { port } = memoryPort({ 'src/shared.ts': 'same' });
    const second = await installComponentTransaction(port, hash, {
      component: { id: 'web', version: '1.0.0' }, files: [{ path: 'src/shared.ts', content: 'same' }], registry: first.registry,
    });
    expect(second.registry.files[0]?.owners).toEqual(['base', 'web']);
    expect(second.preserved).toEqual(['src/shared.ts']);
  });

  it('rejects modified owned files and untracked existing files', async () => {
    const { port } = memoryPort({ 'src/custom.ts': 'user edit', 'src/foreign.ts': 'foreign' });
    const registry: OwnershipRegistry = {
      version: 1, components: [{ id: 'base', version: '1.0.0' }],
      files: [{ path: 'src/custom.ts', owners: ['base'], generatedHash: 'sha256:generated' }],
    };
    await expect(installComponentTransaction(port, hash, {
      component: { id: 'web', version: '1.0.0' },
      files: [{ path: 'src/custom.ts', content: 'generated' }], registry,
    })).rejects.toThrow('diubah');
    await expect(installComponentTransaction(port, hash, {
      component: { id: 'web', version: '1.0.0' },
      files: [{ path: 'src/foreign.ts', content: 'new' }], registry,
    })).rejects.toThrow('tidak tercatat');
  });

  it('rolls back files when a later operation fails', async () => {
    const { port, files } = memoryPort({ '.quoravel/components.json': 'old-registry' });
    await expect(installComponentTransaction(port, hash, {
      component: { id: 'web', version: '1.0.0' },
      files: [{ path: 'src/a.ts', content: 'a' }, { path: 'src/b.ts', content: 'b' }],
      registry: empty,
    })).rejects.toThrow('simulated disk failure');
    expect(files.has('src/a.ts')).toBe(false);
    expect(files.has('src/b.ts')).toBe(false);
    expect(files.get('.quoravel/components.json')).toBe('old-registry');
  });

  it('uninstalls only unchanged final-owner files and preserves modified/shared data', async () => {
    const registry: OwnershipRegistry = {
      version: 1,
      components: [{ id: 'web', version: '1.0.0' }, { id: 'auth', version: '1.0.0' }],
      files: [
        { path: 'src/web.ts', owners: ['web'], generatedHash: 'sha256:generated' },
        { path: 'src/shared.ts', owners: ['web', 'auth'], generatedHash: 'sha256:shared' },
        { path: 'src/custom.ts', owners: ['web'], generatedHash: 'sha256:original' },
      ],
    };
    const { port, files } = memoryPort({
      'src/web.ts': 'generated', 'src/shared.ts': 'shared', 'src/custom.ts': 'user edit',
    });
    const result = await uninstallComponentTransaction(port, hash, { componentId: 'web', registry });
    expect(files.has('src/web.ts')).toBe(false);
    expect(files.get('src/shared.ts')).toBe('shared');
    expect(files.get('src/custom.ts')).toBe('user edit');
    expect(result.registry.components.map((item) => item.id)).toEqual(['auth']);
    expect([...result.preserved].sort()).toEqual(['src/custom.ts', 'src/shared.ts']);
  });

  it('updates an installed component, removes obsolete owned files and records the new version', async () => {
    const registry: OwnershipRegistry = {
      version: 1,
      components: [{ id: 'web', version: '1.0.0' }],
      files: [
        { path: 'src/current.ts', owners: ['web'], generatedHash: 'sha256:old' },
        { path: 'src/obsolete.ts', owners: ['web'], generatedHash: 'sha256:obsolete' },
      ],
    };
    const { port, files } = memoryPort({
      'src/current.ts': 'old',
      'src/obsolete.ts': 'obsolete',
      '.quoravel/components.json': JSON.stringify(registry),
    }, Number.POSITIVE_INFINITY);
    const result = await updateComponentTransaction(port, hash, {
      component: { id: 'web', version: '2.0.0' },
      files: [
        { path: 'src/current.ts', content: 'new' },
        { path: 'src/added.ts', content: 'added' },
      ],
      registry,
    });
    expect(files.get('src/current.ts')).toBe('new');
    expect(files.get('src/added.ts')).toBe('added');
    expect(files.has('src/obsolete.ts')).toBe(false);
    expect(result.registry.components).toEqual([{ id: 'web', version: '2.0.0' }]);
    expect(result.registry.files.map((file) => file.path)).toEqual(['src/added.ts', 'src/current.ts']);
  });

  it('aborts an update before mutation when an owned file was modified', async () => {
    const registry: OwnershipRegistry = {
      version: 1,
      components: [{ id: 'web', version: '1.0.0' }],
      files: [{ path: 'src/current.ts', owners: ['web'], generatedHash: 'sha256:original' }],
    };
    const { port, files } = memoryPort({ 'src/current.ts': 'user edit' });
    await expect(updateComponentTransaction(port, hash, {
      component: { id: 'web', version: '2.0.0' },
      files: [{ path: 'src/current.ts', content: 'new' }],
      registry,
    })).rejects.toThrow('diubah atau hilang');
    expect(files.get('src/current.ts')).toBe('user edit');
  });

  it('blocks updates that would overwrite a shared file', async () => {
    const registry: OwnershipRegistry = {
      version: 1,
      components: [{ id: 'web', version: '1.0.0' }, { id: 'auth', version: '1.0.0' }],
      files: [{ path: 'src/shared.ts', owners: ['web', 'auth'], generatedHash: 'sha256:shared' }],
    };
    const { port, files } = memoryPort({ 'src/shared.ts': 'shared' });
    await expect(updateComponentTransaction(port, hash, {
      component: { id: 'web', version: '2.0.0' },
      files: [{ path: 'src/shared.ts', content: 'breaking change' }],
      registry,
    })).rejects.toThrow('file bersama');
    expect(files.get('src/shared.ts')).toBe('shared');
  });

  it('rolls back all replaced files if registry commit fails during update', async () => {
    const registry: OwnershipRegistry = {
      version: 1,
      components: [{ id: 'web', version: '1.0.0' }],
      files: [
        { path: 'src/a.ts', owners: ['web'], generatedHash: 'sha256:a-old' },
        { path: 'src/b.ts', owners: ['web'], generatedHash: 'sha256:b-old' },
      ],
    };
    const { port, files } = memoryPort({
      'src/a.ts': 'a-old',
      'src/b.ts': 'b-old',
    });
    await expect(updateComponentTransaction(port, hash, {
      component: { id: 'web', version: '2.0.0' },
      files: [
        { path: 'src/a.ts', content: 'a-new' },
        { path: 'src/b.ts', content: 'b-new' },
      ],
      registry,
    })).rejects.toThrow('simulated disk failure');
    expect(files.get('src/a.ts')).toBe('a-old');
    expect(files.get('src/b.ts')).toBe('b-old');
    expect(files.has('.quoravel/components.json')).toBe(false);
  });

});

