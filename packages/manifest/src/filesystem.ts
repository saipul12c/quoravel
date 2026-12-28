import { createHash, randomUUID } from 'node:crypto';
import { constants } from 'node:fs';
import { lstat, mkdir, open, realpath, rename, rm } from 'node:fs/promises';
import { dirname, join, relative, resolve, sep } from 'node:path';
import type { ApplicationManifest, RuntimeVersions } from './index.js';
import { resolveComposition } from './index.js';
import type { ContentHasher, InstallComponentsTransactionInput, InstallFile, LifecycleFilePort, OwnershipRegistry } from './lifecycle.js';
import { installComponentTransaction, installComponentsTransaction, normalizeOwnedPath, uninstallComponentTransaction, updateComponentTransaction, validateOwnershipRegistry } from './lifecycle.js';

export interface NodeLifecycleFilePortOptions { readonly projectRoot: string; readonly registryPath?: string }
export interface ProjectLockOptions { readonly projectRoot: string; readonly timeoutMs?: number; readonly retryMs?: number }
export interface ProjectLock { readonly lockPath: string; readonly ownerId: string; release(): Promise<void> }
const REGISTRY = '.quoravel/components.json';
const LOCK = '.quoravel/lifecycle.lock';

function within(root: string, target: string): boolean {
  const rel = relative(root, target);
  return rel === '' || (rel !== '..' && !rel.startsWith(`..${sep}`) && !rel.startsWith(sep));
}
async function rejectSymlink(root: string, path: string, leaf = true): Promise<void> {
  const parts = path.split('/');
  const count = leaf ? parts.length : parts.length - 1;
  let current = root;
  for (let i = 0; i < count; i++) {
    current = join(current, parts[i]!);
    try {
      const info = await lstat(current);
      if (info.isSymbolicLink()) throw new Error(`Symlink tidak diizinkan pada jalur lifecycle: ${parts.slice(0, i + 1).join('/')}`);
      if (i < count - 1 && !info.isDirectory()) throw new Error(`Komponen path bukan direktori: ${current}`);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return;
      throw error;
    }
  }
}

/** Filesystem adapter: root containment, symlink rejection, regular-file checks and atomic replacement. */
export async function createNodeLifecycleFilePort(options: NodeLifecycleFilePortOptions): Promise<LifecycleFilePort> {
  const root = await realpath(resolve(options.projectRoot));
  if ((options.registryPath ?? REGISTRY) !== REGISTRY) throw new Error('Registry lifecycle harus berada di .quoravel/components.json.');
  const targetFor = (input: string) => {
    const rel = input === REGISTRY ? REGISTRY : normalizeOwnedPath(input);
    const path = resolve(root, ...rel.split('/'));
    if (!within(root, path)) throw new Error(`Path keluar dari project root: ${input}`);
    return { path, rel };
  };
  return {
    async read(input) {
      const target = targetFor(input);
      await rejectSymlink(root, target.rel);
      try {
        const handle = await open(target.path, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0));
        try {
          if (!(await handle.stat()).isFile()) throw new Error(`Bukan file biasa: ${input}`);
          return await handle.readFile('utf8');
        } finally { await handle.close(); }
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
        throw error;
      }
    },
    async writeAtomic(input, content) {
      const target = targetFor(input);
      await rejectSymlink(root, target.rel);
      await mkdir(dirname(target.path), { recursive: true });
      await rejectSymlink(root, target.rel, false);
      const temp = join(dirname(target.path), `.quoravel-tmp-${randomUUID()}`);
      const handle = await open(temp, 'wx', 0o600);
      try { await handle.writeFile(content, 'utf8'); await handle.sync(); }
      catch (error) { await handle.close(); await rm(temp, { force: true }); throw error; }
      await handle.close();
      try { await rename(temp, target.path); }
      catch (error) { await rm(temp, { force: true }); throw error; }
    },
    async remove(input) {
      const target = targetFor(input);
      await rejectSymlink(root, target.rel);
      try {
        const info = await lstat(target.path);
        if (info.isSymbolicLink() || !info.isFile()) throw new Error(`Hanya file biasa yang boleh dihapus: ${input}`);
        await rm(target.path);
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'ENOENT') return;
        throw error;
      }
    },
  };
}
export const sha256Content: ContentHasher = async (content) =>
  `sha256:${createHash('sha256').update(content, 'utf8').digest('hex')}`;

export async function readOwnershipRegistry(port: LifecycleFilePort): Promise<OwnershipRegistry> {
  const raw = await port.read(REGISTRY);
  if (raw === null) return { version: 1, components: [], files: [] };
  let value: unknown;
  try { value = JSON.parse(raw) as unknown; }
  catch { throw new Error('Registry .quoravel/components.json bukan JSON yang valid.'); }
  return validateOwnershipRegistry(value);
}
export async function writeOwnershipRegistry(port: LifecycleFilePort, registry: OwnershipRegistry): Promise<void> {
  const valid = validateOwnershipRegistry(registry);
  await port.writeAtomic(REGISTRY, `${JSON.stringify(valid, null, 2)}\n`);
}

/** Exclusive atomic-directory lock; stale locks are never removed automatically. */
export async function acquireProjectLock(options: ProjectLockOptions): Promise<ProjectLock> {
  const root = await realpath(resolve(options.projectRoot));
  const lockPath = resolve(root, LOCK);
  if (!within(root, lockPath)) throw new Error('Lokasi lock keluar dari project root.');
  await rejectSymlink(root, '.quoravel');
  await mkdir(dirname(lockPath), { recursive: true });
  await rejectSymlink(root, '.quoravel');
  const ownerId = randomUUID();
  const deadline = Date.now() + (options.timeoutMs ?? 10_000);
  const retry = options.retryMs ?? 50;
  while (true) {
    let createdLockIdentity: { readonly dev: number; readonly ino: number } | undefined;
    try {
      await mkdir(lockPath);
      const createdInfo = await lstat(lockPath);
      if (!createdInfo.isDirectory() || createdInfo.isSymbolicLink()) {
        throw new Error('Direktori lifecycle lock berubah saat proses akuisisi.');
      }
      createdLockIdentity = { dev: createdInfo.dev, ino: createdInfo.ino };
      const handle = await open(join(lockPath, 'owner.json'), 'wx', 0o600);
      try {
        await handle.writeFile(JSON.stringify({ id: ownerId, pid: process.pid, createdAt: new Date().toISOString() }), 'utf8');
        await handle.sync();
      } finally { await handle.close(); }
      const acquiredLockIdentity = createdLockIdentity;
      if (!acquiredLockIdentity) throw new Error('Identitas direktori lifecycle lock tidak tersedia.');
      let released = false;
      return {
        lockPath, ownerId,
        async release() {
          if (released) return;
          const currentLockInfo = await lstat(lockPath);
          if (!currentLockInfo.isDirectory() || currentLockInfo.isSymbolicLink() ||
              currentLockInfo.dev !== acquiredLockIdentity.dev || currentLockInfo.ino !== acquiredLockIdentity.ino) {
            throw new Error('Direktori lifecycle lock telah diganti; lock tidak akan dihapus.');
          }
          const ownerPath = join(lockPath, 'owner.json');
          const ownerInfo = await lstat(ownerPath);
          if (ownerInfo.isSymbolicLink() || !ownerInfo.isFile()) throw new Error('File pemilik lock tidak aman; lock tidak akan dihapus.');
          const ownerHandle = await open(ownerPath, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0));
          let ownerText: string;
          try { ownerText = await ownerHandle.readFile('utf8'); } finally { await ownerHandle.close(); }
          const owner = JSON.parse(ownerText) as { id?: unknown };
          if (owner.id !== ownerId) throw new Error('Lock proyek tidak lagi dimiliki proses ini; tidak akan dihapus.');
          await rm(lockPath, { recursive: true });
          released = true;
        },
      };
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST') {
        // Never remove a lock directory unless this attempt created that exact
        // directory inode. In particular, EACCES/ENOTDIR must not trigger
        // cleanup of a lock owned by another process.
        if (createdLockIdentity) {
          try {
            const currentInfo = await lstat(lockPath);
            if (currentInfo.isDirectory() && !currentInfo.isSymbolicLink() &&
                currentInfo.dev === createdLockIdentity.dev && currentInfo.ino === createdLockIdentity.ino) {
              await rm(lockPath, { recursive: true });
            }
          } catch (cleanupError) {
            if ((cleanupError as NodeJS.ErrnoException).code !== 'ENOENT') {
              // Preserve the original acquisition error; manual inspection is safer.
            }
          }
        }
        throw error;
      }
      if (Date.now() >= deadline) throw new Error('Proyek sedang dikunci proses lain. Periksa .quoravel/lifecycle.lock; lock kedaluwarsa tidak dihapus otomatis.');
      await new Promise((done) => setTimeout(done, retry));
    }
  }
}

export async function inspectLifecycleProject(projectRoot: string): Promise<{
  readonly projectRoot: string; readonly registry: OwnershipRegistry; readonly lockPresent: boolean;
  readonly modifiedFiles: readonly string[]; readonly missingFiles: readonly string[];
}> {
  const root = await realpath(resolve(projectRoot));
  const port = await createNodeLifecycleFilePort({ projectRoot: root });
  const registry = await readOwnershipRegistry(port);
  const modifiedFiles: string[] = [];
  const missingFiles: string[] = [];
  for (const file of registry.files) {
    const content = await port.read(file.path);
    if (content === null) missingFiles.push(file.path);
    else if (await sha256Content(content) !== file.generatedHash) modifiedFiles.push(file.path);
  }
  let lockPresent = false;
  try { lockPresent = (await lstat(join(root, LOCK))).isDirectory(); }
  catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error; }
  return { projectRoot: root, registry, lockPresent, modifiedFiles: modifiedFiles.sort(), missingFiles: missingFiles.sort() };
}

/** Runs a complete disk-backed install while holding the project lock. */
export async function installComponentInProject(input: {
  readonly projectRoot: string;
  readonly component: { readonly id: string; readonly version: string; readonly provides?: readonly string[] };
  readonly files: readonly InstallFile[];
  readonly validateRegistry?: (registry: OwnershipRegistry) => void;
}): Promise<import('./lifecycle.js').LifecycleResult> {
  const lock = await acquireProjectLock({ projectRoot: input.projectRoot });
  try {
    const port = await createNodeLifecycleFilePort({ projectRoot: input.projectRoot });
    const registry = await readOwnershipRegistry(port);
    input.validateRegistry?.(registry);
    return await installComponentTransaction(port, sha256Content, {
      component: input.component, files: input.files, registry,
    });
  } finally {
    await lock.release();
  }
}

/** Resolves a manifest catalog and installs its selected artifacts atomically under one project lock. */
export async function installCompositionInProject(input: {
  readonly projectRoot: string;
  readonly roots: readonly string[];
  readonly catalog: readonly ApplicationManifest[];
  readonly artifacts: readonly { readonly id: string; readonly files: readonly InstallFile[] }[];
  readonly runtime?: RuntimeVersions;
}): Promise<import('./lifecycle.js').LifecycleResult & {
  readonly resolution: ReturnType<typeof resolveComposition>;
}> {
  if (input.roots.length === 0) throw new Error('Komposisi harus memiliki minimal satu root.');
  const resolution = resolveComposition({
    roots: input.roots,
    catalog: input.catalog,
    ...(input.runtime !== undefined ? { runtime: input.runtime } : {}),
  });
  if (!resolution.valid) {
    throw new Error(`Komposisi tidak valid: ${resolution.errors.join(' ')}`);
  }

  const manifests = new Map(input.catalog.map((manifest) => [manifest.id ?? manifest.name, manifest]));
  const artifacts = new Map<string, { readonly id: string; readonly files: readonly InstallFile[] }>();
  for (const artifact of input.artifacts) {
    if (artifacts.has(artifact.id)) throw new Error(`Artifact komponen "${artifact.id}" duplikat.`);
    artifacts.set(artifact.id, artifact);
  }

  const components: InstallComponentsTransactionInput['components'][number][] = [];
  for (const id of resolution.order) {
    const manifest = manifests.get(id);
    const artifact = artifacts.get(id);
    if (!manifest || !artifact) {
      throw new Error(`Artifact file untuk komponen "${id}" tidak tersedia; tidak ada perubahan dilakukan.`);
    }
    components.push({
      component: {
        id,
        version: manifest.version,
        ...(manifest.provides !== undefined ? { provides: manifest.provides } : {}),
      },
      files: artifact.files,
    });
  }
  for (const id of artifacts.keys()) {
    if (!resolution.order.includes(id)) throw new Error(`Artifact "${id}" tidak termasuk komposisi yang di-resolve.`);
  }

  const lock = await acquireProjectLock({ projectRoot: input.projectRoot });
  try {
    const port = await createNodeLifecycleFilePort({ projectRoot: input.projectRoot });
    const registry = await readOwnershipRegistry(port);
    const installedIds = new Set(registry.components.map((component) => component.id));
    const installedCapabilities = new Set(registry.components.flatMap((component) => component.provides ?? []));
    for (const id of resolution.order) {
      const manifest = manifests.get(id)!;
      for (const conflict of manifest.conflicts ?? []) {
        if (conflict.id && installedIds.has(conflict.id)) {
          throw new Error(`Komponen "${id}" konflik dengan komponen terpasang "${conflict.id}".`);
        }
        if (conflict.capability && installedCapabilities.has(conflict.capability)) {
          throw new Error(`Komponen "${id}" konflik dengan capability terpasang "${conflict.capability}".`);
        }
      }
    }
    const result = await installComponentsTransaction(port, sha256Content, {
      components,
      registry,
    });
    return { ...result, resolution };
  } finally {
    await lock.release();
  }
}

/** Runs a dependency-ordered multi-component install while holding one project lock. */
export async function installComponentsInProject(input: {
  readonly projectRoot: string;
  readonly components: InstallComponentsTransactionInput['components'];
  readonly validateRegistry?: (registry: OwnershipRegistry) => void;
}): Promise<import('./lifecycle.js').LifecycleResult> {
  const lock = await acquireProjectLock({ projectRoot: input.projectRoot });
  try {
    const port = await createNodeLifecycleFilePort({ projectRoot: input.projectRoot });
    const registry = await readOwnershipRegistry(port);
    input.validateRegistry?.(registry);
    return await installComponentsTransaction(port, sha256Content, {
      components: input.components,
      registry,
    });
  } finally {
    await lock.release();
  }
}

/** Runs a complete disk-backed component update while holding the project lock. */
export async function updateComponentInProject(input: {
  readonly projectRoot: string;
  readonly component: { readonly id: string; readonly version: string; readonly provides?: readonly string[] };
  readonly files: readonly InstallFile[];
  readonly validateRegistry?: (registry: OwnershipRegistry) => void;
}): Promise<import('./lifecycle.js').LifecycleResult> {
  const lock = await acquireProjectLock({ projectRoot: input.projectRoot });
  try {
    const port = await createNodeLifecycleFilePort({ projectRoot: input.projectRoot });
    const registry = await readOwnershipRegistry(port);
    input.validateRegistry?.(registry);
    return await updateComponentTransaction(port, sha256Content, {
      component: input.component, files: input.files, registry,
    });
  } finally {
    await lock.release();
  }
}

/** Runs a complete disk-backed uninstall while holding the project lock. */
export async function uninstallComponentInProject(input: {
  readonly projectRoot: string;
  readonly componentId: string;
}): Promise<import('./lifecycle.js').LifecycleResult> {
  const lock = await acquireProjectLock({ projectRoot: input.projectRoot });
  try {
    const port = await createNodeLifecycleFilePort({ projectRoot: input.projectRoot });
    const registry = await readOwnershipRegistry(port);
    return await uninstallComponentTransaction(port, sha256Content, {
      componentId: input.componentId, registry,
    });
  } finally {
    await lock.release();
  }
}
