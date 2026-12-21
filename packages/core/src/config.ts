/**
 * Minimal dot-path configuration repository with Laravel-like access:
 * `config.get('app.name')`, `config.set('database.connections.sqlite.url', ...)`.
 */
export class ConfigRepository {
  private items: Record<string, unknown>;

  constructor(initial: Record<string, unknown> = {}) {
    this.items = initial;
  }

  get<T = unknown>(key: string, fallback?: T): T {
    const value = this.walk(key);
    return (value === undefined ? fallback : value) as T;
  }

  set(key: string, value: unknown): void {
    const segments = key.split('.');
    let target: Record<string, unknown> = this.items;

    for (let i = 0; i < segments.length - 1; i++) {
      const segment = segments[i]!;
      const next = target[segment];
      if (next === null || typeof next !== 'object') {
        target[segment] = {};
      }
      target = target[segment] as Record<string, unknown>;
    }

    target[segments[segments.length - 1]!] = value;
  }

  has(key: string): boolean {
    return this.walk(key) !== undefined;
  }

  all(): Record<string, unknown> {
    return this.items;
  }

  merge(other: Record<string, unknown>): void {
    this.items = { ...this.items, ...other };
  }

  private walk(key: string): unknown {
    let current: unknown = this.items;
    for (const segment of key.split('.')) {
      if (current === null || typeof current !== 'object') return undefined;
      current = (current as Record<string, unknown>)[segment];
    }
    return current;
  }
}
