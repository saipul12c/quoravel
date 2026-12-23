/**
 * @quoravel/manifest
 *
 * Application manifest model: typed definition, runtime validation,
 * parsing, merging and serialization for `quoravel.manifest.json`-style
 * documents.
 */

export interface ApplicationManifest {
  readonly name: string;
  readonly version: string;
  readonly description?: string;
  readonly providers?: readonly string[];
  readonly modules?: readonly string[];
  readonly extensions?: readonly string[];
  readonly metadata?: Readonly<Record<string, unknown>>;
}

export interface ManifestValidationResult {
  readonly valid: boolean;
  readonly errors: readonly string[];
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
    if (typeof item !== 'string' || item.trim().length === 0) {
      errors.push(`"${key}" berisi entri yang bukan string tidak kosong.`);
      return;
    }
  }
}

export function validateManifest(value: unknown): ManifestValidationResult {
  const errors: string[] = [];
  if (!isRecord(value)) return { valid: false, errors: ['Manifest harus berupa objek.'] };
  if (!isNonEmptyString(value['name'])) errors.push('"name" wajib string tidak kosong.');
  if (!isNonEmptyString(value['version'])) errors.push('"version" wajib string tidak kosong.');
  if (value['description'] !== undefined && typeof value['description'] !== 'string') {
    errors.push('"description" harus string.');
  }
  for (const key of ['providers', 'modules', 'extensions']) validateStringList(value, key, errors);
  if (value['metadata'] !== undefined && !isRecord(value['metadata'])) {
    errors.push('"metadata" harus objek.');
  }
  return { valid: errors.length === 0, errors };
}

export function isApplicationManifest(value: unknown): value is ApplicationManifest {
  return validateManifest(value).valid;
}

/** Identity helper that preserves literal inference for manifests. */
export function defineManifest(manifest: ApplicationManifest): ApplicationManifest {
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

/** Merges two manifests; `override` wins for scalars, lists are unioned. */
export function mergeManifests(base: ApplicationManifest, override: ApplicationManifest): ApplicationManifest {
  const description = firstDefined(override.description, base.description);
  const metadata = { ...(base.metadata ?? {}), ...(override.metadata ?? {}) };
  return {
    name: override.name || base.name,
    version: override.version || base.version,
    ...(description !== undefined ? { description } : {}),
    providers: mergeList(base.providers, override.providers),
    modules: mergeList(base.modules, override.modules),
    extensions: mergeList(base.extensions, override.extensions),
    ...(Object.keys(metadata).length > 0 ? { metadata } : {}),
  };
}

export function serializeManifest(manifest: ApplicationManifest): string {
  return JSON.stringify(manifest, null, 2);
}
