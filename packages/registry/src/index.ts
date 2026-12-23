/**
 * @quoravel/registry
 *
 * Generic keyed registry for components and services. Entries are either
 * concrete values or lazy factories; factories are memoized on first
 * resolution so every caller shares the same instance.
 */

export type RegistryFactory<T> = () => T;

export interface RegisterOptions {
  /** Replace an existing entry. Default `false`. */
  readonly overwrite?: boolean;
}

export interface RegistryEntry<T> {
  readonly key: string;
  readonly value: T;
  readonly createdAt: number;
}

export class Registry<T> {
  private readonly values = new Map<string, T>();
  private readonly factories = new Map<string, RegistryFactory<T>>();
  private readonly createdAt = new Map<string, number>();

  register(key: string, value: T, options: RegisterOptions = {}): this {
    this.assertKey(key);
    if (!options.overwrite && (this.values.has(key) || this.factories.has(key))) {
      throw new Error(`Komponen "${key}" sudah terdaftar.`);
    }
    this.factories.delete(key);
    this.values.set(key, value);
    this.createdAt.set(key, Date.now());
    return this;
  }

  factory(key: string, creator: RegistryFactory<T>, options: RegisterOptions = {}): this {
    this.assertKey(key);
    if (!options.overwrite && (this.values.has(key) || this.factories.has(key))) {
      throw new Error(`Komponen "${key}" sudah terdaftar.`);
    }
    this.values.delete(key);
    this.createdAt.delete(key);
    this.factories.set(key, creator);
    return this;
  }

  /** Resolves a value, creating and caching it from a factory if needed. */
  resolve(key: string): T | undefined {
    if (this.values.has(key)) return this.values.get(key);
    const creator = this.factories.get(key);
    if (!creator) return undefined;
    const created = creator();
    this.values.set(key, created);
    this.createdAt.set(key, Date.now());
    return created;
  }

  require(key: string): T {
    const value = this.resolve(key);
    if (value === undefined) throw new Error(`Komponen "${key}" tidak ditemukan.`);
    return value;
  }

  has(key: string): boolean {
    return this.values.has(key) || this.factories.has(key);
  }

  delete(key: string): boolean {
    const removedFactory = this.factories.delete(key);
    const removedValue = this.values.delete(key);
    this.createdAt.delete(key);
    return removedFactory || removedValue;
  }

  keys(): string[] {
    return [...new Set([...this.values.keys(), ...this.factories.keys()])];
  }

  entries(): RegistryEntry<T>[] {
    return [...this.values.entries()].map(([key, value]) => ({
      key,
      value,
      createdAt: this.createdAt.get(key) ?? 0,
    }));
  }

  get size(): number {
    return this.keys().length;
  }

  clear(): void {
    this.values.clear();
    this.factories.clear();
    this.createdAt.clear();
  }

  private assertKey(key: string): void {
    if (!key.trim()) throw new Error('Kunci registry tidak boleh kosong.');
  }
}

export function createRegistry<T>(): Registry<T> {
  return new Registry<T>();
}
