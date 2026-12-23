/**
 * Minimal dot-path configuration repository with Laravel-like access:
 * `config.get('app.name')`, `config.set('database.connections.sqlite.url', ...)`.
 */
const UNSAFE_CONFIG_SEGMENTS = new Set(['__proto__', 'prototype', 'constructor']);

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
    if (segments.some((segment) => UNSAFE_CONFIG_SEGMENTS.has(segment))) {
      throw new Error('Key konfigurasi tidak boleh memakai segmen prototype bawaan.');
    }
    let target: Record<string, unknown> = this.items;

    for (let i = 0; i < segments.length - 1; i++) {
      const segment = segments[i]!;
      const next = target[segment];
      if (!Object.hasOwn(target, segment) || next === null || typeof next !== 'object') {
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
      if (!Object.hasOwn(current, segment)) return undefined;
      current = (current as Record<string, unknown>)[segment];
    }
    return current;
  }
}
