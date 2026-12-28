/**
 * Transactional component lifecycle primitives.
 *
 * The host CLI supplies filesystem and hashing adapters. This module never
 * invokes a shell or package manager and never trusts manifest paths.
 */
export interface OwnershipRecord {
  readonly path: string;
  readonly owners: readonly string[];
  readonly generatedHash: string;
}

export interface OwnershipRegistry {
  readonly version: 1;
  readonly components: readonly { readonly id: string; readonly version: string; readonly provides?: readonly string[] }[];
  readonly files: readonly OwnershipRecord[];
}

export interface LifecycleFilePort {
  /** Reads UTF-8 text; returns null when the path does not exist. */
  read(path: string): Promise<string | null>;
  /** Must atomically replace one file or leave its previous contents intact. */
  writeAtomic(path: string, content: string): Promise<void>;
  /** Must remove only the named file; missing files are treated as success. */
  remove(path: string): Promise<void>;
}

export type ContentHasher = (content: string) => Promise<string>;

export interface InstallFile {
  readonly path: string;
  readonly content: string;
}

export interface InstallTransactionInput {
  readonly component: { readonly id: string; readonly version: string; readonly provides?: readonly string[] };
  readonly files: readonly InstallFile[];
  readonly registry: OwnershipRegistry;
  readonly registryPath?: string;
}

export interface LifecycleResult {
  readonly registry: OwnershipRegistry;
  readonly changed: readonly string[];
  readonly preserved: readonly string[];
}

export interface UninstallTransactionInput {
  readonly componentId: string;
  readonly registry: OwnershipRegistry;
  readonly registryPath?: string;
}

const DEFAULT_REGISTRY_PATH = '.quoravel/components.json';
const CAPABILITY_PATTERN = /^[a-z][a-z0-9]*(?:[.-][a-z0-9]+)*$/;

function normalizeComponentRecord(component: OwnershipRegistry['components'][number]): OwnershipRegistry['components'][number] {
  validateOwnershipRegistry({ version: 1, components: [component], files: [] });
  return {
    ...component,
    ...(component.provides !== undefined ? { provides: [...component.provides].sort() } : {}),
  };
}

export function normalizeOwnedPath(path: string): string {
  if (typeof path !== 'string' || path.length === 0 || path.includes('\0')) {
    throw new Error('Path komponen tidak valid.');
  }
  const normalized = path.replace(/\\/g, '/');
  if (normalized.startsWith('/') || /^[A-Za-z]:/.test(normalized) || normalized.startsWith('//')) {
    throw new Error(`Path absolut tidak diizinkan: ${path}`);
  }
  const segments = normalized.split('/');
  if (segments.some((part) => part === '' || part === '.' || part === '..')) {
    throw new Error(`Path traversal atau segmen kosong tidak diizinkan: ${path}`);
  }
  if (normalized === '.quoravel' || normalized.startsWith('.quoravel/')) {
    throw new Error('Komponen tidak boleh mengambil alih direktori internal .quoravel.');
  }
  return normalized;
}

export function validateOwnershipRegistry(value: unknown): OwnershipRegistry {
  if (typeof value !== 'object' || value === null) throw new Error('Registry komponen harus berupa objek.');
  const candidate = value as Partial<OwnershipRegistry>;
  if (candidate.version !== 1 || !Array.isArray(candidate.components) || !Array.isArray(candidate.files)) {
    throw new Error('Format registry komponen tidak didukung.');
  }
  const componentIds = new Set<string>();
  for (const component of candidate.components) {
    if (!component || typeof component.id !== 'string' || !component.id.trim() ||
        typeof component.version !== 'string' || !component.version.trim() || componentIds.has(component.id) ||
        (component.provides !== undefined && (!Array.isArray(component.provides) || component.provides.some((item: unknown) => typeof item !== 'string' || !CAPABILITY_PATTERN.test(item)) || new Set(component.provides).size !== component.provides.length))) {
      throw new Error('Daftar komponen di registry tidak valid atau duplikat.');
    }
    componentIds.add(component.id);
  }
  const paths = new Set<string>();
  for (const file of candidate.files) {
    if (!file || typeof file.path !== 'string' || typeof file.generatedHash !== 'string' ||
        !Array.isArray(file.owners) || file.owners.length === 0) {
      throw new Error('Entri kepemilikan file tidak valid.');
    }
    const path = normalizeOwnedPath(file.path);
    if (path !== file.path) throw new Error(`Path registry harus sudah dinormalisasi: ${file.path}`);
    if (paths.has(path)) throw new Error(`Path registry duplikat: ${path}`);
    paths.add(path);
    const owners = new Set<string>();
    for (const owner of file.owners) {
      if (typeof owner !== 'string' || !componentIds.has(owner) || owners.has(owner)) {
        throw new Error(`Pemilik file tidak valid untuk ${path}.`);
      }
      owners.add(owner);
    }
  }
  return candidate as OwnershipRegistry;
}

async function restoreSnapshots(
  port: LifecycleFilePort,
  snapshots: ReadonlyMap<string, string | null>,
): Promise<void> {
  const failures: string[] = [];
  for (const [path, content] of [...snapshots.entries()].reverse()) {
    try {
      if (content === null) await port.remove(path);
      else await port.writeAtomic(path, content);
    } catch {
      failures.push(path);
    }
  }
  if (failures.length) throw new Error(`Rollback tidak lengkap; perlu pemulihan manual: ${failures.join(', ')}.`);
}

/**
 * Applies component files and ownership registry as one rollback-capable
 * transaction. Shared files may be claimed only when their bytes match.
 */
export async function installComponentTransaction(
  port: LifecycleFilePort,
  hash: ContentHasher,
  input: InstallTransactionInput,
): Promise<LifecycleResult> {
  const registry = validateOwnershipRegistry(input.registry);
  const component = normalizeComponentRecord(input.component);
  if (registry.components.some((item) => item.id === component.id)) {
    throw new Error(`Komponen "${input.component.id}" sudah terpasang.`);
  }
  if (!input.component.id.trim() || !input.component.version.trim()) {
    throw new Error('Identitas komponen tidak valid.');
  }
  const files = new Map<string, { content: string; digest: string }>();
  for (const file of input.files) {
    const path = normalizeOwnedPath(file.path);
    if (files.has(path)) throw new Error(`Manifest menghasilkan path duplikat: ${path}`);
    files.set(path, { content: file.content, digest: await hash(file.content) });
  }

  const ownership = new Map(registry.files.map((file) => [file.path, file]));
  const snapshots = new Map<string, string | null>();
  const changed: string[] = [];
  const preserved: string[] = [];
  const nextFiles = new Map(ownership);
  const registryPath = input.registryPath ?? DEFAULT_REGISTRY_PATH;
  if (registryPath !== DEFAULT_REGISTRY_PATH) throw new Error('Lokasi registry lifecycle harus menggunakan path internal Quoravel.');
  try {
    for (const [path, file] of [...files.entries()].sort(([a], [b]) => a.localeCompare(b))) {
      const current = await port.read(path);
      const prior = ownership.get(path);
      if (prior) {
        if (prior.generatedHash !== file.digest) {
          throw new Error(`Konflik konten pada file yang sudah dimiliki: ${path}`);
        }
        if (current === null || await hash(current) !== prior.generatedHash) {
          throw new Error(`File milik komponen telah diubah atau hilang: ${path}`);
        }
        nextFiles.set(path, { ...prior, owners: [...new Set([...prior.owners, input.component.id])].sort() });
        preserved.push(path);
        continue;
      }
      if (current !== null) throw new Error(`File sudah ada dan tidak tercatat sebagai milik Quoravel: ${path}`);
      snapshots.set(path, null);
      await port.writeAtomic(path, file.content);
      changed.push(path);
      nextFiles.set(path, { path, owners: [input.component.id], generatedHash: file.digest });
    }
    const nextRegistry: OwnershipRegistry = {
      version: 1,
      components: [...registry.components, component].sort((a, b) => a.id.localeCompare(b.id)),
      files: [...nextFiles.values()].sort((a, b) => a.path.localeCompare(b.path)),
    };
    const previousRegistry = await port.read(registryPath);
    snapshots.set(registryPath, previousRegistry);
    await port.writeAtomic(registryPath, `${JSON.stringify(nextRegistry, null, 2)}\n`);
    return { registry: nextRegistry, changed, preserved };
  } catch (error) {
    try {
      await restoreSnapshots(port, snapshots);
    } catch (rollbackError) {
      throw new Error(`${error instanceof Error ? error.message : String(error)}; ${rollbackError instanceof Error ? rollbackError.message : String(rollbackError)}`);
    }
    throw error;
  }
}

export interface InstallComponentsTransactionInput {
  /** Components must be supplied in dependency-resolution order. */
  readonly components: readonly Omit<InstallTransactionInput, 'registry'>[];
  readonly registry: OwnershipRegistry;
  readonly registryPath?: string;
}

/**
 * Installs a dependency-ordered component set as one outer transaction.
 * Individual installs retain their normal validation; this wrapper restores
 * the original project snapshot if any later component fails.
 */
export async function installComponentsTransaction(
  port: LifecycleFilePort,
  hash: ContentHasher,
  input: InstallComponentsTransactionInput,
): Promise<LifecycleResult> {
  const registry = validateOwnershipRegistry(input.registry);
  const registryPath = input.registryPath ?? DEFAULT_REGISTRY_PATH;
  if (registryPath !== DEFAULT_REGISTRY_PATH) {
    throw new Error('Lokasi registry lifecycle harus menggunakan path internal Quoravel.');
  }
  if (input.components.length === 0) {
    throw new Error('Batch instalasi harus berisi minimal satu komponen.');
  }

  const ids = new Set(registry.components.map((component) => component.id));
  for (const componentInput of input.components) {
    const componentPath = componentInput.registryPath ?? DEFAULT_REGISTRY_PATH;
    if (componentPath !== registryPath) {
      throw new Error('Seluruh komponen dalam batch harus menggunakan registry lifecycle yang sama.');
    }
    const id = componentInput.component.id;
    if (ids.has(id)) throw new Error(`Komponen "${id}" duplikat atau sudah terpasang dalam batch.`);
    ids.add(id);
  }

  const snapshots = new Map<string, string | null>();
  const trackedPort: LifecycleFilePort = {
    read: async (path) => {
      const content = await port.read(path);
      if (!snapshots.has(path)) snapshots.set(path, content);
      return content;
    },
    writeAtomic: async (path, content) => {
      if (!snapshots.has(path)) snapshots.set(path, await port.read(path));
      await port.writeAtomic(path, content);
    },
    remove: async (path) => {
      if (!snapshots.has(path)) snapshots.set(path, await port.read(path));
      await port.remove(path);
    },
  };

  let currentRegistry = registry;
  const changed = new Set<string>();
  const preserved = new Set<string>();
  try {
    for (const componentInput of input.components) {
      const result = await installComponentTransaction(trackedPort, hash, {
        ...componentInput,
        registry: currentRegistry,
        registryPath,
      });
      currentRegistry = result.registry;
      result.changed.forEach((path) => changed.add(path));
      result.preserved.forEach((path) => preserved.add(path));
    }
    return {
      registry: currentRegistry,
      changed: [...changed].sort(),
      preserved: [...preserved].sort(),
    };
  } catch (error) {
    try {
      await restoreSnapshots(port, snapshots);
    } catch (rollbackError) {
      throw new Error(`${error instanceof Error ? error.message : String(error)}; ${rollbackError instanceof Error ? rollbackError.message : String(rollbackError)}`);
    }
    throw error;
  }
}

export interface UpdateComponentTransactionInput {
  readonly component: { readonly id: string; readonly version: string; readonly provides?: readonly string[] };
  readonly files: readonly InstallFile[];
  readonly registry: OwnershipRegistry;
  readonly registryPath?: string;
}

/**
 * Reconciles one installed component with a new file set. Every old owned file
 * is checked before mutation; modified files and incompatible shared updates
 * abort the operation. New files, replacements, removals and registry changes
 * are rolled back together if any write fails.
 */
export async function updateComponentTransaction(
  port: LifecycleFilePort,
  hash: ContentHasher,
  input: UpdateComponentTransactionInput,
): Promise<LifecycleResult> {
  const registry = validateOwnershipRegistry(input.registry);
  const installed = registry.components.find((item) => item.id === input.component.id);
  if (!installed) throw new Error(`Komponen "${input.component.id}" belum terpasang.`);
  const component = normalizeComponentRecord({
    ...input.component,
    ...(input.component.provides === undefined && installed.provides !== undefined ? { provides: installed.provides } : {}),
  });
  if (!component.id.trim() || !component.version.trim()) {
    throw new Error('Identitas komponen tidak valid.');
  }
  if (installed.version === input.component.version) {
    throw new Error(`Komponen "${input.component.id}" sudah berada pada versi ${input.component.version}.`);
  }
  const registryPath = input.registryPath ?? DEFAULT_REGISTRY_PATH;
  if (registryPath !== DEFAULT_REGISTRY_PATH) {
    throw new Error('Lokasi registry lifecycle harus menggunakan path internal Quoravel.');
  }

  const nextContent = new Map<string, { content: string; digest: string }>();
  for (const file of input.files) {
    const path = normalizeOwnedPath(file.path);
    if (nextContent.has(path)) throw new Error(`Manifest menghasilkan path duplikat: ${path}`);
    nextContent.set(path, { content: file.content, digest: await hash(file.content) });
  }

  const previousOwnership = new Map(registry.files.map((file) => [file.path, file]));
  const currentOwned = [...previousOwnership.values()].filter((file) => file.owners.includes(input.component.id));
  const snapshots = new Map<string, string | null>();
  const changed: string[] = [];
  const preserved: string[] = [];
  const nextOwnership = new Map(previousOwnership);

  // Preflight all files before the first mutation. This avoids partial writes
  // for predictable drift/conflict errors.
  const currentContents = new Map<string, string | null>();
  for (const prior of currentOwned) {
    const current = await port.read(prior.path);
    currentContents.set(prior.path, current);
    if (current === null || await hash(current) !== prior.generatedHash) {
      throw new Error(`File milik komponen telah diubah atau hilang; update dibatalkan: ${prior.path}`);
    }
  }
  for (const [path, next] of nextContent) {
    const prior = previousOwnership.get(path);
    const current = currentContents.has(path) ? currentContents.get(path)! : await port.read(path);
    if (prior && !prior.owners.includes(input.component.id)) {
      if (prior.generatedHash !== next.digest || current === null || await hash(current) !== prior.generatedHash) {
        throw new Error(`Update bertentangan dengan file yang dimiliki komponen lain: ${path}`);
      }
    } else if (!prior && current !== null) {
      throw new Error(`File sudah ada dan tidak tercatat sebagai milik Quoravel: ${path}`);
    } else if (prior && prior.owners.length > 1 && prior.generatedHash !== next.digest) {
      throw new Error(`Update akan mengubah file bersama milik komponen lain: ${path}`);
    }
    currentContents.set(path, current);
  }

  try {
    // Remove files no longer emitted by this component.
    for (const prior of currentOwned) {
      if (nextContent.has(prior.path)) continue;
      const remaining = prior.owners.filter((owner) => owner !== input.component.id);
      if (remaining.length) {
        nextOwnership.set(prior.path, { ...prior, owners: remaining });
        preserved.push(prior.path);
      } else {
        const current = currentContents.get(prior.path) ?? null;
        if (current !== null) {
          snapshots.set(prior.path, current);
          await port.remove(prior.path);
          changed.push(prior.path);
        }
        nextOwnership.delete(prior.path);
      }
    }

    for (const [path, next] of [...nextContent.entries()].sort(([a], [b]) => a.localeCompare(b))) {
      const prior = previousOwnership.get(path);
      const current = currentContents.get(path) ?? null;
      if (prior && prior.generatedHash === next.digest) {
        nextOwnership.set(path, {
          ...prior,
          owners: [...new Set([...prior.owners, input.component.id])].sort(),
        });
        preserved.push(path);
        continue;
      }
      if (current !== null) snapshots.set(path, current);
      else snapshots.set(path, null);
      await port.writeAtomic(path, next.content);
      changed.push(path);
      nextOwnership.set(path, {
        path,
        owners: prior ? [...new Set([...prior.owners, input.component.id])].sort() : [input.component.id],
        generatedHash: next.digest,
      });
    }

    const nextRegistry: OwnershipRegistry = {
      version: 1,
      components: registry.components
        .map((item) => {
          if (item.id !== input.component.id) return item;
          return component;
        })
        .sort((a, b) => a.id.localeCompare(b.id)),
      files: [...nextOwnership.values()].sort((a, b) => a.path.localeCompare(b.path)),
    };
    const previousRegistry = await port.read(registryPath);
    snapshots.set(registryPath, previousRegistry);
    await port.writeAtomic(registryPath, `${JSON.stringify(nextRegistry, null, 2)}\n`);
    return { registry: nextRegistry, changed, preserved };
  } catch (error) {
    try {
      await restoreSnapshots(port, snapshots);
    } catch (rollbackError) {
      throw new Error(`${error instanceof Error ? error.message : String(error)}; ${rollbackError instanceof Error ? rollbackError.message : String(rollbackError)}`);
    }
    throw error;
  }
}

/**
 * Removes ownership first and deletes only unchanged files whose final owner
 * is being removed. Modified/shared files remain untouched and are reported.
 */
export async function uninstallComponentTransaction(
  port: LifecycleFilePort,
  hash: ContentHasher,
  input: UninstallTransactionInput,
): Promise<LifecycleResult> {
  const registry = validateOwnershipRegistry(input.registry);
  if (!registry.components.some((item) => item.id === input.componentId)) {
    throw new Error(`Komponen "${input.componentId}" tidak terpasang.`);
  }
  const snapshots = new Map<string, string | null>();
  const changed: string[] = [];
  const preserved: string[] = [];
  const nextFiles: OwnershipRecord[] = [];
  const registryPath = input.registryPath ?? DEFAULT_REGISTRY_PATH;
  if (registryPath !== DEFAULT_REGISTRY_PATH) throw new Error('Lokasi registry lifecycle harus menggunakan path internal Quoravel.');
  try {
    for (const file of registry.files) {
      if (!file.owners.includes(input.componentId)) {
        nextFiles.push(file);
        continue;
      }
      const remainingOwners = file.owners.filter((owner) => owner !== input.componentId);
      if (remainingOwners.length > 0) {
        nextFiles.push({ ...file, owners: remainingOwners });
        preserved.push(file.path);
        continue;
      }
      const current = await port.read(file.path);
      if (current === null || await hash(current) !== file.generatedHash) {
        // Drop this component's ownership record, but preserve user data.
        preserved.push(file.path);
        continue;
      }
      snapshots.set(file.path, current);
      await port.remove(file.path);
      changed.push(file.path);
    }
    const nextRegistry: OwnershipRegistry = {
      version: 1,
      components: registry.components.filter((item) => item.id !== input.componentId),
      files: nextFiles.sort((a, b) => a.path.localeCompare(b.path)),
    };
    const previousRegistry = await port.read(registryPath);
    snapshots.set(registryPath, previousRegistry);
    await port.writeAtomic(registryPath, `${JSON.stringify(nextRegistry, null, 2)}\n`);
    return { registry: nextRegistry, changed, preserved };
  } catch (error) {
    try {
      await restoreSnapshots(port, snapshots);
    } catch (rollbackError) {
      throw new Error(`${error instanceof Error ? error.message : String(error)}; ${rollbackError instanceof Error ? rollbackError.message : String(rollbackError)}`);
    }
    throw error;
  }
}
