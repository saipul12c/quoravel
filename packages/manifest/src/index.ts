/**
 * @quoravel/manifest
 *
 * Validated application/component manifests, deterministic dependency
 * resolution, compatibility checks, lockfile generation and safe removal
 * planning. This package performs no filesystem writes or shell execution.
 */

export interface ManifestDependency {
  readonly id: string;
  readonly range?: string;
  readonly optional?: boolean;
}

export interface ManifestConflict {
  readonly id?: string;
  readonly capability?: string;
  readonly reason?: string;
}

export interface ManifestOwnedFile {
  readonly path: string;
  readonly hash: string;
}

export interface ApplicationManifest {
  readonly name: string;
  readonly version: string;
  readonly id?: string;
  readonly kind?: 'application' | 'starter' | 'module' | 'integration' | 'theme' | 'package';
  readonly description?: string;
  readonly providers?: readonly string[];
  readonly modules?: readonly string[];
  readonly extensions?: readonly string[];
  readonly requires?: readonly ManifestDependency[];
  readonly provides?: readonly string[];
  readonly conflicts?: readonly ManifestConflict[];
  readonly engines?: Readonly<{ node?: string; quoravel?: string }>;
  readonly files?: readonly ManifestOwnedFile[];
  readonly metadata?: Readonly<Record<string, unknown>>;
}

export interface ManifestValidationResult {
  readonly valid: boolean;
  readonly errors: readonly string[];
}

export interface RuntimeVersions {
  readonly node?: string;
  readonly quoravel?: string;
}

export interface ResolveCompositionOptions {
  readonly roots: readonly string[];
  readonly catalog: readonly ApplicationManifest[];
  readonly runtime?: RuntimeVersions;
}

export interface ResolvedComponent {
  readonly id: string;
  readonly version: string;
  readonly kind: ApplicationManifest['kind'];
  readonly requires: readonly ManifestDependency[];
  readonly provides: readonly string[];
}

export interface CompositionLockfile {
  readonly lockfileVersion: 1;
  readonly roots: readonly string[];
  readonly components: readonly ResolvedComponent[];
}

export interface CompositionResolution {
  readonly valid: boolean;
  readonly errors: readonly string[];
  readonly warnings: readonly string[];
  readonly order: readonly string[];
  readonly lockfile?: CompositionLockfile;
}

export interface InstalledOwnership {
  readonly path: string;
  readonly owners: readonly string[];
  readonly generatedHash: string;
  readonly currentHash: string;
}

export interface UninstallPlan {
  readonly componentId: string;
  readonly remove: readonly string[];
  readonly preserveModified: readonly string[];
  readonly preserveShared: readonly string[];
  readonly unknownOwnership: readonly string[];
  readonly remainingComponents: readonly string[];
  readonly safe: boolean;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function validateStringList(record: Record<string, unknown>, key: string, errors: string[]): void {
  const value = record[key];
  if (value === undefined) return;
  if (!Array.isArray(value)) {
    errors.push(`"${key}" harus berupa array string.`);
    return;
  }
  for (const item of value) {
    if (!isNonEmptyString(item)) {
      errors.push(`"${key}" berisi entri yang bukan string tidak kosong.`);
      return;
    }
  }
}

function validateCapabilities(record: Record<string, unknown>, errors: string[]): void {
  const value = record['provides'];
  if (value === undefined) return;
  if (!Array.isArray(value)) { errors.push('"provides" harus berupa array capability.'); return; }
  const seen = new Set<string>();
  for (const [index, capability] of value.entries()) {
    if (typeof capability !== 'string' || !/^[a-z][a-z0-9]*(?:[.-][a-z0-9]+)*$/.test(capability)) {
      errors.push(`"provides[${index}]" harus berupa capability ID lowercase yang valid.`); continue;
    }
    if (seen.has(capability)) errors.push(`Capability "${capability}" didaftarkan lebih dari sekali.`);
    seen.add(capability);
  }
}

function validateDependencies(value: unknown, errors: string[]): void {
  if (value === undefined) return;
  if (!Array.isArray(value)) {
    errors.push('"requires" harus berupa array dependensi.');
    return;
  }
  const seen = new Set<string>();
  for (const [index, dependency] of value.entries()) {
    if (!isRecord(dependency) || !isNonEmptyString(dependency['id'])) {
      errors.push(`"requires[${index}]" wajib memiliki id string tidak kosong.`);
      continue;
    }
    if (seen.has(dependency['id'])) errors.push(`Dependensi "${dependency['id']}" didaftarkan lebih dari sekali.`);
    seen.add(dependency['id']);
    if (dependency['range'] !== undefined && !isNonEmptyString(dependency['range'])) {
      errors.push(`"requires[${index}].range" harus string tidak kosong.`);
    }
    if (dependency['optional'] !== undefined && typeof dependency['optional'] !== 'boolean') {
      errors.push(`"requires[${index}].optional" harus boolean.`);
    }
  }
}

export function validateManifest(value: unknown): ManifestValidationResult {
  const errors: string[] = [];
  if (!isRecord(value)) return { valid: false, errors: ['Manifest harus berupa objek.'] };
  if (!isNonEmptyString(value['name'])) errors.push('"name" wajib string tidak kosong.');
  if (!isNonEmptyString(value['version'])) errors.push('"version" wajib string tidak kosong.');
  if (value['id'] !== undefined && !isNonEmptyString(value['id'])) errors.push('"id" harus string tidak kosong.');
  if (value['description'] !== undefined && typeof value['description'] !== 'string') {
    errors.push('"description" harus string.');
  }
  const kinds = ['application', 'starter', 'module', 'integration', 'theme', 'package'];
  if (value['kind'] !== undefined && !kinds.includes(String(value['kind']))) errors.push('"kind" tidak dikenal.');
  for (const key of ['providers', 'modules', 'extensions']) validateStringList(value, key, errors);
  validateCapabilities(value, errors);
  validateDependencies(value['requires'], errors);
  if (value['conflicts'] !== undefined) {
    if (!Array.isArray(value['conflicts'])) errors.push('"conflicts" harus berupa array.');
    else for (const [index, conflict] of value['conflicts'].entries()) {
      if (!isRecord(conflict) || (conflict['id'] === undefined && conflict['capability'] === undefined)) {
        errors.push(`"conflicts[${index}]" harus menyebut id atau capability.`);
      } else if (
        (conflict['id'] !== undefined && !isNonEmptyString(conflict['id'])) ||
        (conflict['capability'] !== undefined && (typeof conflict['capability'] !== 'string' || !/^[a-z][a-z0-9]*(?:[.-][a-z0-9]+)*$/.test(conflict['capability'])))
      ) errors.push(`"conflicts[${index}]" memiliki id/capability yang tidak valid.`);
    }
  }
  if (value['engines'] !== undefined) {
    if (!isRecord(value['engines'])) errors.push('"engines" harus berupa objek.');
    else for (const key of ['node', 'quoravel']) {
      if (value['engines'][key] !== undefined && !isNonEmptyString(value['engines'][key])) {
        errors.push(`"engines.${key}" harus string tidak kosong.`);
      }
    }
  }
  if (value['files'] !== undefined) {
    if (!Array.isArray(value['files'])) errors.push('"files" harus berupa array.');
    else for (const [index, file] of value['files'].entries()) {
      if (!isRecord(file) || !isNonEmptyString(file['path']) || !isNonEmptyString(file['hash'])) {
        errors.push(`"files[${index}]" wajib memiliki path dan hash.`);
      } else if (file['path'].startsWith('/') || /^[A-Za-z]:[\\/]/.test(file['path']) || file['path'].startsWith('\\\\') || file['path'].includes('\0') || file['path'].split(/[\\/]/).includes('..')) {
        errors.push(`"files[${index}].path" harus relatif dan tidak boleh keluar dari proyek.`);
      }
    }
  }
  if (value['metadata'] !== undefined && !isRecord(value['metadata'])) errors.push('"metadata" harus objek.');
  return { valid: errors.length === 0, errors };
}

export function isApplicationManifest(value: unknown): value is ApplicationManifest {
  return validateManifest(value).valid;
}

export function defineManifest<T extends ApplicationManifest>(manifest: T): T {
  return manifest;
}

export function parseManifest(value: unknown): ApplicationManifest {
  if (isApplicationManifest(value)) return value;
  const { errors } = validateManifest(value);
  throw new Error(`Manifest tidak valid: ${errors.join(' ')}`);
}

function mergeList(base?: readonly string[], override?: readonly string[]): string[] {
  return [...new Set([...(base ?? []), ...(override ?? [])])];
}

function firstDefined<T>(...values: Array<T | undefined>): T | undefined {
  for (const value of values) if (value !== undefined) return value;
  return undefined;
}

/** Merges two manifests; override wins for scalars and dependency IDs are unioned. */
export function mergeManifests(base: ApplicationManifest, override: ApplicationManifest): ApplicationManifest {
  const description = firstDefined(override.description, base.description);
  const id = firstDefined(override.id, base.id);
  const kind = firstDefined(override.kind, base.kind);
  const engines = firstDefined(override.engines, base.engines);
  const metadata = { ...(base.metadata ?? {}), ...(override.metadata ?? {}) };
  const requires = new Map<string, ManifestDependency>();
  for (const dependency of [...(base.requires ?? []), ...(override.requires ?? [])]) requires.set(dependency.id, dependency);
  return {
    name: override.name || base.name,
    version: override.version || base.version,
    ...(id !== undefined ? { id } : {}),
    ...(kind !== undefined ? { kind } : {}),
    ...(description !== undefined ? { description } : {}),
    providers: mergeList(base.providers, override.providers),
    modules: mergeList(base.modules, override.modules),
    extensions: mergeList(base.extensions, override.extensions),
    requires: [...requires.values()].sort((a, b) => a.id.localeCompare(b.id)),
    provides: mergeList(base.provides, override.provides),
    conflicts: [...(base.conflicts ?? []), ...(override.conflicts ?? [])],
    ...(engines !== undefined ? { engines } : {}),
    files: [...(base.files ?? []), ...(override.files ?? [])],
    ...(Object.keys(metadata).length > 0 ? { metadata } : {}),
  };
}

export function serializeManifest(manifest: ApplicationManifest): string {
  return JSON.stringify(manifest, null, 2);
}

function versionParts(version: string): number[] | undefined {
  const match = version.trim().match(/^v?(\d+)\.(\d+)\.(\d+)(?:[-+][0-9A-Za-z.-]+)?$/);
  return match ? [Number(match[1]), Number(match[2]), Number(match[3])] : undefined;
}

function rangeVersionParts(version: string): number[] | undefined {
  const match = version.trim().match(/^v?(\d+)(?:\.(\d+))?(?:\.(\d+))?$/);
  return match ? [Number(match[1]), Number(match[2] ?? 0), Number(match[3] ?? 0)] : undefined;
}


/** Supports exact, wildcard, ^, ~ and simple comparator ranges without executing package managers. */
export function satisfiesVersion(version: string, range = '*'): boolean {
  if (range === '*' || range === 'latest') return versionParts(version) !== undefined;
  const clauses = range.trim().split(/\s+/).filter(Boolean);
  if (clauses.length === 0) return false;
  return clauses.every((clause) => {
    const match = clause.match(/^(\^|~|>=|<=|>|<)?\s*(v?\d+(?:\.\d+)?(?:\.\d+)?)$/);
    if (!match) return false;
    const operator = match[1] ?? '=';
    const target = match[2]!;
    const current = versionParts(version);
    const expected = rangeVersionParts(target);
    if (!current || !expected) return false;
    let comparison = 0;
    for (let index = 0; index < 3; index++) {
      if (current[index] !== expected[index]) { comparison = current[index]! - expected[index]!; break; }
    }
    if (operator === '=') return comparison === 0;
    if (operator === '>=') return comparison >= 0;
    if (operator === '<=') return comparison <= 0;
    if (operator === '>') return comparison > 0;
    if (operator === '<') return comparison < 0;
    if (operator === '~') return current[0] === expected[0] && current[1] === expected[1] && comparison >= 0;
    if (expected[0]! > 0) return current[0] === expected[0] && comparison >= 0;
    if (expected[1]! > 0) return current[0] === 0 && current[1] === expected[1] && comparison >= 0;
    return current[0] === 0 && current[1] === 0 && current[2] === expected[2] && comparison >= 0;
  });
}

function manifestId(manifest: ApplicationManifest): string {
  return manifest.id ?? manifest.name;
}

export function resolveComposition(options: ResolveCompositionOptions): CompositionResolution {
  const errors: string[] = [];
  const warnings: string[] = [];
  const catalog = new Map<string, ApplicationManifest>();
  for (const manifest of options.catalog) {
    const validation = validateManifest(manifest);
    if (!validation.valid) {
      errors.push(`Manifest "${manifest.name}" tidak valid: ${validation.errors.join(' ')}`);
      continue;
    }
    const id = manifestId(manifest);
    if (catalog.has(id)) errors.push(`ID komponen "${id}" duplikat di katalog.`);
    else catalog.set(id, manifest);
  }
  if (errors.length > 0) return { valid: false, errors, warnings, order: [] };

  const selected = new Map<string, ApplicationManifest>();
  const visiting: string[] = [];
  const visited = new Set<string>();
  const visit = (id: string, requestedBy: string): void => {
    const manifest = catalog.get(id);
    if (!manifest) {
      errors.push(`Komponen "${requestedBy}" membutuhkan "${id}", tetapi tidak tersedia di katalog.`);
      return;
    }
    if (visiting.includes(id)) {
      errors.push(`Siklus dependensi terdeteksi: ${[...visiting.slice(visiting.indexOf(id)), id].join(' -> ')}.`);
      return;
    }
    if (visited.has(id)) return;
    visiting.push(id);
    selected.set(id, manifest);
    for (const dependency of [...(manifest.requires ?? [])].sort((a, b) => a.id.localeCompare(b.id))) {
      const target = catalog.get(dependency.id);
      if (!target) {
        if (dependency.optional) {
          warnings.push(`Dependensi opsional "${dependency.id}" untuk "${id}" tidak tersedia.`);
          continue;
        }
        errors.push(`Komponen "${id}" membutuhkan "${dependency.id}", tetapi tidak tersedia di katalog.`);
        continue;
      }
      if (dependency.range && !satisfiesVersion(target.version, dependency.range)) {
        errors.push(`Komponen "${id}" membutuhkan "${dependency.id}" ${dependency.range}, versi katalog ${target.version} tidak cocok.`);
        continue;
      }
      visit(dependency.id, id);
    }
    visiting.pop();
    visited.add(id);
  };

  for (const root of [...new Set(options.roots)].sort()) visit(root, 'root');
  for (const id of options.roots) if (!catalog.has(id)) errors.push(`Komponen root "${id}" tidak ditemukan.`);

  const selectedIds = new Set(selected.keys());
  const capabilities = new Map<string, string[]>();
  for (const [id, manifest] of selected) for (const capability of manifest.provides ?? []) {
    const owners = capabilities.get(capability) ?? [];
    owners.push(id);
    capabilities.set(capability, owners);
  }
  for (const [id, manifest] of selected) {
    for (const conflict of manifest.conflicts ?? []) {
      if (conflict.id && selectedIds.has(conflict.id)) errors.push(`Komponen "${id}" konflik dengan "${conflict.id}"${conflict.reason ? `: ${conflict.reason}` : ''}.`);
      if (conflict.capability && capabilities.has(conflict.capability)) {
        errors.push(`Komponen "${id}" konflik dengan capability "${conflict.capability}" yang disediakan oleh ${capabilities.get(conflict.capability)!.join(', ')}.`);
      }
    }
    for (const [engine, actual] of Object.entries(options.runtime ?? {})) {
      const range = manifest.engines?.[engine as 'node' | 'quoravel'];
      if (range && actual && !satisfiesVersion(actual, range)) {
        errors.push(`Komponen "${id}" membutuhkan ${engine} ${range}, runtime terdeteksi ${actual}.`);
      }
    }
  }

  const order = [...visited].filter((id) => selected.has(id));
  const lockComponents = order.map((id) => {
    const manifest = selected.get(id)!;
    return {
      id,
      version: manifest.version,
      kind: manifest.kind ?? 'package',
      requires: [...(manifest.requires ?? [])].sort((a, b) => a.id.localeCompare(b.id)),
      provides: [...(manifest.provides ?? [])].sort(),
    };
  }).sort((a, b) => a.id.localeCompare(b.id));
  if (errors.length > 0) return { valid: false, errors, warnings, order };
  const lockfile: CompositionLockfile = {
    lockfileVersion: 1,
    roots: [...new Set(options.roots)].sort(),
    components: lockComponents,
  };
  return { valid: true, errors, warnings, order, lockfile };
}

/**
 * Plans removal without touching disk. A file is removable only when the
 * selected component is its sole owner and its current hash still matches
 * the generated hash. Modified/shared/unknown files are preserved.
 */
export function planUninstall(
  componentId: string,
  installedComponents: readonly string[],
  ownership: readonly InstalledOwnership[],
): UninstallPlan {
  const remove: string[] = [];
  const preserveModified: string[] = [];
  const preserveShared: string[] = [];
  const unknownOwnership: string[] = [];
  for (const file of ownership) {
    if (file.owners.length === 0) {
      unknownOwnership.push(file.path);
      continue;
    }
    if (!file.owners.includes(componentId)) continue;
    if (file.owners.length === 0) {
      unknownOwnership.push(file.path);
    } else if (file.owners.some((owner) => owner !== componentId)) {
      preserveShared.push(file.path);
    } else if (file.currentHash !== file.generatedHash) {
      preserveModified.push(file.path);
    } else {
      remove.push(file.path);
    }
  }
  const safe = unknownOwnership.length === 0;
  return {
    componentId,
    remove: remove.sort(),
    preserveModified: preserveModified.sort(),
    preserveShared: preserveShared.sort(),
    unknownOwnership: unknownOwnership.sort(),
    remainingComponents: installedComponents.filter((id) => id !== componentId).sort(),
    safe,
  };
}

export * from './lifecycle.js';
