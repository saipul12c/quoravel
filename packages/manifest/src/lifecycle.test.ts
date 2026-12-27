import { describe, expect, it } from 'vitest';
import {
  installComponentTransaction,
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


describe('capability metadata in ownership registry', () => {
  it('persists optional provides metadata while accepting legacy registry v1', async () => {
    const root = await project(); const port = await createNodeLifecycleFilePort({ projectRoot: root });
    await writeOwnershipRegistry(port, { version: 1, components: [{ id: 'legacy', version: '1.0.0' }], files: [] });
    expect((await readOwnershipRegistry(port)).components[0]).toEqual({ id: 'legacy', version: '1.0.0' });
    const installed = await installComponentInProject({ projectRoot: root, component: { id: 'storage', version: '1.0.0', provides: ['storage.driver', 'storage.local'] }, files: [{ path: 'src/storage.ts', content: 'export const storage = true;' }] });
    expect(installed.registry.components.find((item) => item.id === 'storage')?.provides).toEqual(['storage.driver', 'storage.local']);
    expect((await readOwnershipRegistry(port)).components.find((item) => item.id === 'storage')?.provides).toEqual(['storage.driver', 'storage.local']);
  });
  it('rejects malformed or duplicate capability metadata in the registry', async () => {
    const root = await project(); const port = await createNodeLifecycleFilePort({ projectRoot: root });
    await expect(writeOwnershipRegistry(port, { version: 1, components: [{ id: 'bad', version: '1.0.0', provides: ['storage.driver', 'storage.driver'] }], files: [] })).rejects.toThrow('registry');
    await expect(writeOwnershipRegistry(port, { version: 1, components: [{ id: 'bad', version: '1.0.0', provides: ['invalid capability'] }], files: [] })).rejects.toThrow('registry');
  });
});
