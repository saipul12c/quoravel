/**
 * @quoravel/metadata
 *
 * Typed metadata storage backed by a `Map`: namespaced keys, merge
 * helpers for object values, prefix listing, and snapshot export.
 */

export type MetadataValue = unknown;

export interface MetadataEntry<T = MetadataValue> {
  readonly key: string;
  readonly value: T;
  readonly updatedAt: number;
}

export class MetadataStore {
  private readonly entries = new Map<string, MetadataEntry>();

  constructor(initial?: Readonly<Record<string, MetadataValue>>) {
    if (initial) {
      for (const [key, value] of Object.entries(initial)) this.set(key, value);
    }
  }

  set<T>(key: string, value: T): this {
    this.assertKey(key);
    this.entries.set(key, { key, value, updatedAt: Date.now() });
    return this;
  }

  get<T = MetadataValue>(key: string): T | undefined {
    return this.entries.get(key)?.value as T | undefined;
  }

  require<T = MetadataValue>(key: string): T {
    const value = this.get<T>(key);
    if (value === undefined) throw new Error(`Metadata "${key}" tidak ditemukan.`);
    return value;
  }

  has(key: string): boolean {
    return this.entries.has(key);
  }

  delete(key: string): boolean {
    return this.entries.delete(key);
  }

  /** Merges `patch` into the object stored under `key`. */
  merge(key: string, patch: Readonly<Record<string, MetadataValue>>): Record<string, MetadataValue> {
    const current = this.get<Record<string, MetadataValue>>(key) ?? {};
    const next = { ...current, ...patch };
    this.set(key, next);
    return next;
  }

  /** Lists entries whose key starts with `prefix` (all entries by default). */
  list(prefix = ''): MetadataEntry[] {
    return [...this.entries.values()].filter((entry) => entry.key.startsWith(prefix));
  }

  keys(): string[] {
    return [...this.entries.keys()];
  }

  get size(): number {
    return this.entries.size;
  }

  clear(): void {
    this.entries.clear();
  }

  /** Plain-object snapshot of every stored value. */
  toObject(): Record<string, MetadataValue> {
    const result: Record<string, MetadataValue> = {};
    for (const [key, entry] of this.entries) result[key] = entry.value;
    return result;
  }

  private assertKey(key: string): void {
    if (!key.trim()) throw new Error('Kunci metadata tidak boleh kosong.');
  }
}

export function createMetadata(initial?: Readonly<Record<string, MetadataValue>>): MetadataStore {
  return new MetadataStore(initial);
}
