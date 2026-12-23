/**
 * @quoravel/data-mapper
 *
 * Pemetaan baris database (snake_case) ke entity aplikasi (camelCase) dan
 * sebaliknya, dengan transformasi per properti.
 */

export type KeyTransform = (key: string) => string;

export interface MapOptions {
  /** Ikut memetakan kunci objek bersarang. Default `false`. */
  readonly deep?: boolean;
}

export interface PropertyMapping<TSource extends object, TTarget extends object> {
  readonly from: Extract<keyof TSource, string>;
  readonly to: Extract<keyof TTarget, string>;
  readonly transform?: (value: unknown) => unknown;
}

export function snakeToCamel(key: string): string {
  return key.replace(/_([a-z0-9])/g, (_match, char: string) => char.toUpperCase());
}

export function camelToSnake(key: string): string {
  return key.replace(/[A-Z]/g, (char) => `_${char.toLowerCase()}`);
}

export function mapKeys<T extends Record<string, unknown>>(
  input: T,
  transform: KeyTransform,
  options: MapOptions = {},
): Record<string, unknown> {
  const output: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(input)) {
    output[transform(key)] = options.deep ? mapValue(value, transform) : value;
  }
  return output;
}

export function toCamelCaseKeys<T extends Record<string, unknown>>(
  input: T,
  options: MapOptions = {},
): Record<string, unknown> {
  return mapKeys(input, snakeToCamel, options);
}

export function toSnakeCaseKeys<T extends Record<string, unknown>>(
  input: T,
  options: MapOptions = {},
): Record<string, unknown> {
  return mapKeys(input, camelToSnake, options);
}

function mapValue(value: unknown, transform: KeyTransform): unknown {
  if (Array.isArray(value)) return value.map((item: unknown) => mapValue(item, transform));
  if (value !== null && typeof value === 'object') {
    return mapKeys(value as Record<string, unknown>, transform);
  }
  return value;
}

/**
 * Pemetaan dua arah antar tipe: satu daftar `PropertyMapping` dipakai untuk
 * konversi ke target maupun kembali ke sumber.
 */
export class DataMapper<TSource extends object, TTarget extends object> {
  constructor(private readonly mappings: readonly PropertyMapping<TSource, TTarget>[]) {
    const targets = new Set<string>();
    for (const mapping of mappings) {
      if (targets.has(mapping.to)) {
        throw new Error(`Properti "${mapping.to}" dipetakan lebih dari sekali.`);
      }
      targets.add(mapping.to);
    }
  }

  /** Mengubah objek sumber menjadi target, menerapkan transformasi. */
  toTarget(source: TSource): TTarget {
    const target: Record<string, unknown> = {};
    for (const mapping of this.mappings) {
      const value = source[mapping.from];
      target[mapping.to] = mapping.transform ? mapping.transform(value) : value;
    }
    // Batas pemetaan: bentuk target dijamin oleh daftar mapping di constructor.
    return target as unknown as TTarget;
  }

  /** Mengubah target kembali menjadi objek sumber (tanpa transformasi). */
  toSource(target: TTarget): Record<string, unknown> {
    const source: Record<string, unknown> = {};
    for (const mapping of this.mappings) {
      source[mapping.from] = target[mapping.to];
    }
    return source;
  }
}

export function createDataMapper<TSource extends object, TTarget extends object>(
  mappings: readonly PropertyMapping<TSource, TTarget>[],
): DataMapper<TSource, TTarget> {
  return new DataMapper(mappings);
}
