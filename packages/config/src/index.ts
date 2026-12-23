import type { ConfigContract } from '@quoravel/contracts';
import { ConfigRepository } from '@quoravel/core';

/**
 * @quoravel/config
 *
 * Configuration ergonomics: `defineConfig()` for typed literals, deep
 * merging of layered sources and a `ConfigLoader` that can hand its data to
 * the repository from `@quoravel/core`.
 */

export { ConfigRepository, envBool, envInt, parseEnv } from '@quoravel/core';
export type { ConfigContract } from '@quoravel/contracts';

export type ConfigTree = Record<string, unknown>;

const UNSAFE_SEGMENTS = new Set(['__proto__', 'prototype', 'constructor']);

/** Identity helper that keeps literal types for autocomplete. */
export function defineConfig<T extends ConfigTree>(config: T): T {
  return config;
}

function isPlainObject(value: unknown): value is ConfigTree {
  if (value === null || typeof value !== 'object') return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function mergeInto(target: ConfigTree, source: ConfigTree): void {
  for (const [key, value] of Object.entries(source)) {
    if (UNSAFE_SEGMENTS.has(key)) continue;
    const current = target[key];
    if (isPlainObject(current) && isPlainObject(value)) mergeInto(current, value);
    else if (Array.isArray(value)) target[key] = [...value];
    else target[key] = value;
  }
}

/**
 * Deep-merges configuration sources from lowest to highest precedence.
 * Plain objects merge recursively; arrays and primitives are replaced.
 */
export function mergeConfig(...sources: Array<ConfigTree | undefined>): ConfigTree {
  const result: ConfigTree = {};
  for (const source of sources) {
    if (source) mergeInto(result, source);
  }
  return result;
}

/** Reads a dot-path value from a plain object. */
export function getPath<T = unknown>(tree: ConfigTree, path: string, fallback?: T): T {
  let current: unknown = tree;
  for (const segment of path.split('.')) {
    if (current === null || typeof current !== 'object' || !Object.hasOwn(current, segment)) {
      return fallback as T;
    }
    current = (current as ConfigTree)[segment];
  }
  return (current === undefined ? fallback : current) as T;
}

/** Checks whether a dot-path exists. */
export function hasPath(tree: ConfigTree, path: string): boolean {
  let current: unknown = tree;
  for (const segment of path.split('.')) {
    if (current === null || typeof current !== 'object' || !Object.hasOwn(current, segment)) {
      return false;
    }
    current = (current as ConfigTree)[segment];
  }
  return true;
}

/** Writes a dot-path value, creating intermediate objects as needed. */
export function setPath(tree: ConfigTree, path: string, value: unknown): void {
  const segments = path.split('.');
  if (segments.some((segment) => UNSAFE_SEGMENTS.has(segment))) {
    throw new Error('Key konfigurasi tidak boleh memakai segmen prototype bawaan.');
  }

  let target = tree;
  for (let i = 0; i < segments.length - 1; i++) {
    const segment = segments[i]!;
    if (!isPlainObject(target[segment])) target[segment] = {};
    target = target[segment] as ConfigTree;
  }
  target[segments[segments.length - 1]!] = value;
}

/** Loads layered configuration and exposes `ConfigContract` access. */
export class ConfigLoader implements ConfigContract {
  private readonly data: ConfigTree;

  constructor(initial: ConfigTree = {}) {
    this.data = mergeConfig(initial);
  }

  /** Merges another source into the loader (higher precedence). */
  load(source: ConfigTree): this {
    mergeInto(this.data, source);
    return this;
  }

  get<T = unknown>(key: string, fallback?: T): T {
    if (Object.hasOwn(this.data, key)) return this.data[key] as T;
    return getPath<T>(this.data, key, fallback);
  }

  set(key: string, value: unknown): void {
    setPath(this.data, key, value);
  }

  has(key: string): boolean {
    return Object.hasOwn(this.data, key) || hasPath(this.data, key);
  }

  all(): ConfigTree {
    return this.data;
  }

  /** Exposes the loaded tree through the core repository. */
  toRepository(): ConfigRepository {
    return new ConfigRepository(this.data);
  }
}

export function createConfig(initial: ConfigTree = {}): ConfigLoader {
  return new ConfigLoader(initial);
}
