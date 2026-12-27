import { describe, expect, it } from 'vitest';
import {
  installComponentTransaction,
  normalizeOwnedPath,
  uninstallComponentTransaction,
  validateOwnershipRegistry,
  type LifecycleFilePort,
  type OwnershipRegistry,
} from './lifecycle.js';

function memoryPort(initial: Record<string, string> = {}) {
  const files = new Map(Object.entries(initial));
  let writes = 0;
  const port: LifecycleFilePort = {
    read: async (path) => files.get(path) ?? null,
    writeAtomic: async (path, content) => {
      writes += 1;
      if (writes === 3) throw new Error('simulated disk failure');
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
});
