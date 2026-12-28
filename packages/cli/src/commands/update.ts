import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readFile, realpath } from 'node:fs/promises';
import { createNodeLifecycleFilePort, updateComponentInProject } from '../../../manifest/src/filesystem.js';
import { normalizeOwnedPath, satisfiesVersion, validateManifest } from '../../../manifest/src/index.js';
import type { ApplicationManifest, OwnershipRegistry } from '../../../manifest/src/index.js';
import type { ParsedArgs } from '../args.js';

interface ComponentFileSource { readonly source: string; readonly path: string }
interface ComponentDescriptor {
  readonly manifest: ApplicationManifest;
  readonly files: readonly ComponentFileSource[];
}
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
function parseDescriptor(value: unknown): ComponentDescriptor {
  if (!isRecord(value) || !isRecord(value.manifest) || !Array.isArray(value.files)) {
    throw new Error('Descriptor harus memiliki objek manifest dan array files.');
  }
  const validation = validateManifest(value.manifest);
  if (!validation.valid) throw new Error(`Manifest komponen tidak valid: ${validation.errors.join(' ')}`);
  const files: ComponentFileSource[] = value.files.map((item, index) => {
    if (!isRecord(item) || typeof item.source !== 'string' || typeof item.path !== 'string') {
      throw new Error(`files[${index}] wajib memiliki source dan path string.`);
    }
    return { source: normalizeOwnedPath(item.source), path: normalizeOwnedPath(item.path) };
  });
  if (files.length === 0) throw new Error('Komponen harus menyediakan minimal satu file.');
  if (new Set(files.map((file) => file.path)).size !== files.length) {
    throw new Error('Descriptor berisi target file duplikat.');
  }
  return { manifest: value.manifest as unknown as ApplicationManifest, files };
}
async function getCliPackageVersion(): Promise<string | undefined> {
  let directory = dirname(fileURLToPath(import.meta.url));
  for (let depth = 0; depth < 5; depth++) {
    try {
      const value = JSON.parse(await readFile(resolve(directory, 'package.json'), 'utf8')) as { name?: string; version?: string };
      if (value.name === '@quoravel/cli') return value.version;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT' && !(error instanceof SyntaxError)) throw error;
    }
    const parent = resolve(directory, '..');
    if (parent === directory) break;
    directory = parent;
  }
  return undefined;
}
function validateAgainstInstalled(manifest: ApplicationManifest, registry: OwnershipRegistry, ignoreComponentId?: string): string[] {
  const installed = new Map(registry.components.map((component) => [component.id, component.version]));
  const warnings: string[] = [];
  for (const dependency of manifest.requires ?? []) {
    const version = installed.get(dependency.id);
    if (!version) {
      if (dependency.optional) warnings.push(`Dependensi opsional ${dependency.id} belum terpasang.`);
      else throw new Error(`Dependensi wajib ${dependency.id} belum terpasang.`);
    } else if (dependency.range && !satisfiesVersion(version, dependency.range)) {
      throw new Error(`Dependensi ${dependency.id} membutuhkan ${dependency.range}, versi terpasang ${version} tidak cocok.`);
    }
  }
  for (const conflict of manifest.conflicts ?? []) {
    if (conflict.id && conflict.id !== ignoreComponentId && installed.has(conflict.id)) {
      throw new Error(`Komponen ${manifest.id ?? manifest.name} konflik dengan ${conflict.id}.`);
    }
    if (conflict.capability && registry.components.some((component) => component.id !== ignoreComponentId && component.provides?.includes(conflict.capability!))) throw new Error(`Komponen ${manifest.id ?? manifest.name} konflik dengan capability ${conflict.capability}.`);
  }
  if (manifest.engines?.node && !satisfiesVersion(process.versions.node, manifest.engines.node)) {
    throw new Error(`Komponen membutuhkan Node ${manifest.engines.node}, runtime saat ini ${process.versions.node}.`);
  }
  return warnings;
}

/** Updates an installed component from a local descriptor with drift protection and rollback. */
export async function updateCommand(args: ParsedArgs): Promise<number> {
  const sourceArg = args.positionals[0];
  if (!sourceArg) {
    console.error('Penggunaan: quora update <direktori-komponen>');
    return 1;
  }
  const componentRoot = await realpath(resolve(process.cwd(), sourceArg));
  const sourcePort = await createNodeLifecycleFilePort({ projectRoot: componentRoot });
  const descriptorText = await sourcePort.read('quoravel.component.json');
  if (descriptorText === null) throw new Error('File quoravel.component.json tidak ditemukan di direktori komponen.');
  let raw: unknown;
  try { raw = JSON.parse(descriptorText) as unknown; }
  catch { throw new Error('quoravel.component.json bukan JSON yang valid.'); }
  const descriptor = parseDescriptor(raw);
  const files = [];
  for (const entry of descriptor.files) {
    const content = await sourcePort.read(entry.source);
    if (content === null) throw new Error(`File sumber komponen tidak ditemukan: ${entry.source}`);
    files.push({ path: entry.path, content });
  }
  const id = descriptor.manifest.id ?? descriptor.manifest.name;
  if (descriptor.manifest.engines?.quoravel) {
    const cliVersion = await getCliPackageVersion();
    if (!cliVersion || !satisfiesVersion(cliVersion, descriptor.manifest.engines.quoravel)) {
      throw new Error(`Komponen membutuhkan Quoravel ${descriptor.manifest.engines.quoravel}, versi CLI saat ini ${cliVersion ?? 'tidak diketahui'}.`);
    }
  }
  const warnings: string[] = [];
  const result = await updateComponentInProject({
    projectRoot: process.cwd(),
    component: { id, version: descriptor.manifest.version, ...(descriptor.manifest.provides !== undefined ? { provides: [...descriptor.manifest.provides].sort() } : {}) },
    files,
    validateRegistry(registry) {
      if (!registry.components.some((component) => component.id === id)) {
        throw new Error(`Komponen "${id}" belum terpasang.`);
      }
      warnings.push(...validateAgainstInstalled(descriptor.manifest, registry, id));
    },
  });
  console.log(`✔ Komponen ${id}@${descriptor.manifest.version} diperbarui (${result.changed.length} file berubah).`);
  for (const warning of warnings) console.warn(`Peringatan: ${warning}`);
  for (const path of result.preserved) console.log(`  Dipertahankan: ${path}`);
  return 0;
}
