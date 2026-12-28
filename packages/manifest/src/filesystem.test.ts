import { mkdir, mkdtemp, readFile, rename, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { acquireProjectLock, createNodeLifecycleFilePort, inspectLifecycleProject, installComponentInProject, installComponentsInProject, installCompositionInProject, readOwnershipRegistry, sha256Content, uninstallComponentInProject, writeOwnershipRegistry } from './filesystem.js';
const roots: string[] = [];
async function project() { const root = await mkdtemp(join(tmpdir(), 'qrv-life-')); roots.push(root); return root; }
afterEach(async () => { await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true }))); });

describe('Node lifecycle filesystem adapter', () => {
  it('writes atomically, reads UTF-8 and removes files', async () => {
    const root = await project(); const port = await createNodeLifecycleFilePort({ projectRoot: root });
    await port.writeAtomic('src/a.txt', 'hello'); expect(await port.read('src/a.txt')).toBe('hello');
    await port.remove('src/a.txt'); expect(await port.read('src/a.txt')).toBeNull();
  });
  it('rejects symlinked parent directories', async () => {
    const root = await project(); const outside = await project();
    await writeFile(join(outside, 'secret'), 'secret'); await symlink(outside, join(root, 'linked'), 'dir');
    const port = await createNodeLifecycleFilePort({ projectRoot: root });
    await expect(port.read('linked/secret')).rejects.toThrow('Symlink');
    await expect(port.writeAtomic('linked/new', 'bad')).rejects.toThrow('Symlink');
  });
  it('loads, validates and atomically writes the protected registry path', async () => {
    const root = await project(); const port = await createNodeLifecycleFilePort({ projectRoot: root });
    expect(await readOwnershipRegistry(port)).toEqual({ version: 1, components: [], files: [] });
    await writeOwnershipRegistry(port, { version: 1, components: [{ id: 'web', version: '1.0.0' }], files: [] });
    expect(JSON.parse(await readFile(join(root, '.quoravel/components.json'), 'utf8')).components).toHaveLength(1);
    await port.writeAtomic('.quoravel/components.json', '{broken');
    await expect(readOwnershipRegistry(port)).rejects.toThrow('JSON');
  });
  it('computes deterministic SHA-256 hashes', async () => {
    expect(await sha256Content('hello')).toMatch(/^sha256:[a-f0-9]{64}$/);
    expect(await sha256Content('hello')).toBe(await sha256Content('hello'));
    expect(await sha256Content('hello')).not.toBe(await sha256Content('world'));
  });
  it('serializes competing project operations', async () => {
    const root = await project(); const first = await acquireProjectLock({ projectRoot: root, timeoutMs: 100, retryMs: 5 });
    await expect(acquireProjectLock({ projectRoot: root, timeoutMs: 20, retryMs: 5 })).rejects.toThrow('dikunci');
    await first.release(); const second = await acquireProjectLock({ projectRoot: root }); await second.release();
  });
  it('refuses to release a replaced lock directory even when the owner marker is copied', async () => {
    const root = await project();
    const lock = await acquireProjectLock({ projectRoot: root });
    const displaced = `${lock.lockPath}.displaced`;
    await rename(lock.lockPath, displaced);
    await mkdir(lock.lockPath);
    await writeFile(join(lock.lockPath, 'owner.json'), JSON.stringify({ id: lock.ownerId }));
    await expect(lock.release()).rejects.toThrow(/direktori lifecycle lock telah diganti/i);
    expect(await readFile(join(lock.lockPath, 'owner.json'), 'utf8')).toContain(lock.ownerId);
    expect(await readFile(join(displaced, 'owner.json'), 'utf8')).toContain(lock.ownerId);
  });

  it('refuses to release a lock after its owner marker changes', async () => {
    const root = await project(); const lock = await acquireProjectLock({ projectRoot: root });
    await writeFile(join(lock.lockPath, 'owner.json'), JSON.stringify({ id: 'foreign' }));
    await expect(lock.release()).rejects.toThrow('tidak lagi dimiliki');
  });
  it('reports drift and missing owned files without deleting user data', async () => {
    const root = await project(); const port = await createNodeLifecycleFilePort({ projectRoot: root });
    await port.writeAtomic('src/changed.ts', 'user edit');
    await writeOwnershipRegistry(port, { version: 1, components: [{ id: 'web', version: '1.0.0' }], files: [
      { path: 'src/changed.ts', owners: ['web'], generatedHash: await sha256Content('original') },
      { path: 'src/missing.ts', owners: ['web'], generatedHash: await sha256Content('missing') },
    ] });
    const report = await inspectLifecycleProject(root);
    expect(report.modifiedFiles).toEqual(['src/changed.ts']); expect(report.missingFiles).toEqual(['src/missing.ts']);
    expect(await port.read('src/changed.ts')).toBe('user edit');
  });
  it('reports active locks to diagnostics', async () => {
    const root = await project(); const lock = await acquireProjectLock({ projectRoot: root });
    expect((await inspectLifecycleProject(root)).lockPresent).toBe(true);
    await lock.release(); expect((await inspectLifecycleProject(root)).lockPresent).toBe(false);
  });
});

describe('disk-backed lifecycle orchestration', () => {
  it('installs and uninstalls owned files while managing the registry', async () => {
    const root = await project();
    const installed = await installComponentInProject({
      projectRoot: root, component: { id: 'web', version: '1.0.0' },
      files: [{ path: 'src/web.ts', content: 'export const web = true;' }],
    });
    expect(installed.registry.components.map((item) => item.id)).toEqual(['web']);
    const removed = await uninstallComponentInProject({ projectRoot: root, componentId: 'web' });
    expect(removed.registry.components).toEqual([]);
    const port = await createNodeLifecycleFilePort({ projectRoot: root });
    expect(await port.read('src/web.ts')).toBeNull();
  });

  it('installs a dependency-ordered component batch under one project lock', async () => {
    const root = await project();
    const result = await installComponentsInProject({
      projectRoot: root,
      components: [
        { component: { id: 'base', version: '1.0.0' }, files: [{ path: 'src/shared.ts', content: 'shared' }] },
        { component: { id: 'feature', version: '1.0.0' }, files: [{ path: 'src/shared.ts', content: 'shared' }, { path: 'src/feature.ts', content: 'feature' }] },
      ],
    });
    expect(result.registry.components.map((component) => component.id)).toEqual(['base', 'feature']);
    expect(result.registry.files.find((file) => file.path === 'src/shared.ts')?.owners).toEqual(['base', 'feature']);
    const report = await inspectLifecycleProject(root);
    expect(report.lockPresent).toBe(false);
    expect(report.modifiedFiles).toEqual([]);
    expect(report.missingFiles).toEqual([]);
  });

  it('releases the project lock when batch preflight fails', async () => {
    const root = await project();
    await expect(installComponentsInProject({
      projectRoot: root,
      components: [
        { component: { id: 'duplicate', version: '1.0.0' }, files: [{ path: 'src/one.ts', content: 'one' }] },
        { component: { id: 'duplicate', version: '1.0.0' }, files: [{ path: 'src/two.ts', content: 'two' }] },
      ],
    })).rejects.toThrow('duplikat');
    expect((await inspectLifecycleProject(root)).lockPresent).toBe(false);
    expect((await createNodeLifecycleFilePort({ projectRoot: root })).read('src/one.ts')).resolves.toBeNull();
  });

  it('preserves a user-modified file during disk-backed uninstall', async () => {
    const root = await project();
    await installComponentInProject({
      projectRoot: root, component: { id: 'web', version: '1.0.0' },
      files: [{ path: 'src/web.ts', content: 'generated' }],
    });
    const port = await createNodeLifecycleFilePort({ projectRoot: root });
    await port.writeAtomic('src/web.ts', 'user change');
    const result = await uninstallComponentInProject({ projectRoot: root, componentId: 'web' });
    expect(result.preserved).toContain('src/web.ts');
    expect(await port.read('src/web.ts')).toBe('user change');
  });
});

describe('lock owner symlink protection', () => {
  it('refuses to follow a symlinked owner marker during release', async () => {
    const root = await project();
    const outside = await project();
    const lock = await acquireProjectLock({ projectRoot: root });
    await rm(join(lock.lockPath, 'owner.json'));
    await writeFile(join(outside, 'owner.json'), JSON.stringify({ id: lock.ownerId }));
    await symlink(join(outside, 'owner.json'), join(lock.lockPath, 'owner.json'), 'file');
    await expect(lock.release()).rejects.toThrow('tidak aman');
    expect(await readFile(join(outside, 'owner.json'), 'utf8')).toContain(lock.ownerId);
  });
});


describe('capability metadata in ownership registry', () => {
  it('persists optional provides metadata while accepting legacy registry v1', async () => {
    const root = await project();
    const port = await createNodeLifecycleFilePort({ projectRoot: root });
    await writeOwnershipRegistry(port, {
      version: 1,
      components: [{ id: 'legacy', version: '1.0.0' }],
      files: [],
    });
    expect((await readOwnershipRegistry(port)).components[0]).toEqual({
      id: 'legacy',
      version: '1.0.0',
    });

    const installed = await installComponentInProject({
      projectRoot: root,
      component: { id: 'storage', version: '1.0.0', provides: ['storage.driver', 'storage.local'] },
      files: [{ path: 'src/storage.ts', content: 'export const storage = true;' }],
    });
    expect(installed.registry.components.find((item) => item.id === 'storage')?.provides)
      .toEqual(['storage.driver', 'storage.local']);
    expect((await readOwnershipRegistry(port)).components.find((item) => item.id === 'storage')?.provides)
      .toEqual(['storage.driver', 'storage.local']);
  });

  it('rejects malformed or duplicate capability metadata in the registry', async () => {
    const root = await project();
    const port = await createNodeLifecycleFilePort({ projectRoot: root });
    await expect(writeOwnershipRegistry(port, {
      version: 1,
      components: [{ id: 'bad', version: '1.0.0', provides: ['storage.driver', 'storage.driver'] }],
      files: [],
    })).rejects.toThrow('registry');
    await expect(writeOwnershipRegistry(port, {
      version: 1,
      components: [{ id: 'bad', version: '1.0.0', provides: ['invalid capability'] }],
      files: [],
    })).rejects.toThrow('registry');
    await expect(writeOwnershipRegistry(port, {
      version: 1,
      components: [{ id: 'bad', version: '1.0.0', provides: ['Storage.Driver'] }],
      files: [],
    })).rejects.toThrow('registry');
  });
  it('resolves dependencies and installs composition artifacts in dependency order', async () => {
    const root = await project();
    const result = await installCompositionInProject({
      projectRoot: root,
      roots: ['feature'],
      runtime: { node: '22.0.0', quoravel: '0.2.0-beta.3' },
      catalog: [
        { id: 'feature', name: 'Feature', version: '1.2.0', kind: 'module', requires: [{ id: 'base', range: '^1.0.0' }] },
        { id: 'base', name: 'Base', version: '1.1.0', kind: 'package', provides: ['storage.local'] },
      ],
      artifacts: [
        { id: 'feature', files: [{ path: 'src/feature.ts', content: 'feature' }] },
        { id: 'base', files: [{ path: 'src/base.ts', content: 'base' }] },
      ],
    });
    expect(result.resolution.valid).toBe(true);
    expect(result.resolution.order).toEqual(['base', 'feature']);
    expect(result.registry.components.map((component) => component.id)).toEqual(['base', 'feature']);
    expect(result.registry.components[0]?.provides).toEqual(['storage.local']);
    expect(await readFile(join(root, 'src/base.ts'), 'utf8')).toBe('base');
    expect(await readFile(join(root, 'src/feature.ts'), 'utf8')).toBe('feature');
    expect((await inspectLifecycleProject(root)).modifiedFiles).toEqual([]);
  });

  it('rejects an empty composition root set before creating lifecycle state', async () => {
    const root = await project();
    await expect(installCompositionInProject({
      projectRoot: root, roots: [], catalog: [], artifacts: [],
    })).rejects.toThrow('minimal satu root');
    await expect(readFile(join(root, '.quoravel', 'lifecycle.lock', 'owner.json'), 'utf8')).rejects.toMatchObject({ code: 'ENOENT' });
  });

  it('rejects incomplete composition artifacts before acquiring the project lock', async () => {
    const root = await project();
    await expect(installCompositionInProject({
      projectRoot: root,
      roots: ['feature'],
      catalog: [
        { id: 'base', name: 'Base', version: '1.0.0' },
        { id: 'feature', name: 'Feature', version: '1.0.0', requires: [{ id: 'base' }] },
      ],
      artifacts: [{ id: 'feature', files: [{ path: 'src/feature.ts', content: 'feature' }] }],
    })).rejects.toThrow('Artifact file untuk komponen "base" tidak tersedia');
    await expect(readFile(join(root, '.quoravel', 'lifecycle.lock', 'owner.json'), 'utf8')).rejects.toMatchObject({ code: 'ENOENT' });
    await expect(readFile(join(root, 'src/feature.ts'), 'utf8')).rejects.toMatchObject({ code: 'ENOENT' });
  });

  it('blocks composition conflicts against capabilities already installed in the project', async () => {
    const root = await project();
    await installComponentInProject({
      projectRoot: root,
      component: { id: 'existing-storage', version: '1.0.0', provides: ['storage.remote'] },
      files: [{ path: 'src/storage.ts', content: 'existing' }],
    });
    await expect(installCompositionInProject({
      projectRoot: root,
      roots: ['local-storage'],
      catalog: [{
        id: 'local-storage', name: 'Local storage', version: '1.0.0',
        conflicts: [{ capability: 'storage.remote' }],
      }],
      artifacts: [{ id: 'local-storage', files: [{ path: 'src/local.ts', content: 'local' }] }],
    })).rejects.toThrow('konflik dengan capability terpasang "storage.remote"');
    expect(await readFile(join(root, 'src/storage.ts'), 'utf8')).toBe('existing');
    await expect(readFile(join(root, 'src/local.ts'), 'utf8')).rejects.toMatchObject({ code: 'ENOENT' });
  });

  it('rejects runtime-incompatible compositions without creating project lifecycle state', async () => {
    const root = await project();
    await expect(installCompositionInProject({
      projectRoot: root,
      roots: ['modern'],
      runtime: { node: '18.0.0' },
      catalog: [{ id: 'modern', name: 'Modern', version: '1.0.0', engines: { node: '>=20' } }],
      artifacts: [{ id: 'modern', files: [{ path: 'src/modern.ts', content: 'modern' }] }],
    })).rejects.toThrow('runtime terdeteksi 18.0.0');
    await expect(readFile(join(root, '.quoravel', 'lifecycle.lock', 'owner.json'), 'utf8')).rejects.toMatchObject({ code: 'ENOENT' });
  });

});
