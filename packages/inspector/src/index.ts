/**
 * @quoravel/inspector
 *
 * Runtime inspection: turn any value into a readable string or a
 * structured description without external dependencies.
 */

export type ValueKind =
  | 'null'
  | 'undefined'
  | 'boolean'
  | 'number'
  | 'bigint'
  | 'string'
  | 'symbol'
  | 'function'
  | 'array'
  | 'object'
  | 'date'
  | 'map'
  | 'set'
  | 'error';

export interface ValueDescription {
  kind: ValueKind;
  /** Constructor name when the value is an object. */
  constructor: string | null;
  /** Number of entries for arrays, maps, sets and plain objects. */
  size: number | null;
  /** Human readable single-line summary. */
  summary: string;
}

export interface FormatterContext {
  depth: number;
  maxEntries: number;
}

export interface ValueFormatter {
  name: string;
  match(value: unknown): boolean;
  format(value: unknown, context: FormatterContext): string;
}

export interface InspectOptions {
  /** Maximum nesting depth before values are collapsed. Default `3`. */
  depth?: number;
  /** Maximum entries shown per level. Default `25`. */
  maxEntries?: number;
  /** Custom formatters checked before the built-in ones. */
  formatters?: ValueFormatter[];
}

const DEFAULT_DEPTH = 3;
const DEFAULT_MAX_ENTRIES = 25;

export function describe(value: unknown): ValueDescription {
  if (value === null) return { kind: 'null', constructor: null, size: null, summary: 'null' };
  if (value === undefined) return { kind: 'undefined', constructor: null, size: null, summary: 'undefined' };
  if (typeof value === 'string') {
    return { kind: 'string', constructor: null, size: value.length, summary: JSON.stringify(value) };
  }
  if (typeof value === 'boolean' || typeof value === 'number' || typeof value === 'bigint' || typeof value === 'symbol') {
    return { kind: typeof value, constructor: null, size: null, summary: String(value) };
  }
  if (typeof value === 'function') {
    return { kind: 'function', constructor: null, size: null, summary: `[Function ${value.name || 'anonymous'}]` };
  }
  const prototype = Object.getPrototypeOf(value) as { constructor?: { name?: string } } | null;
  const constructorName = prototype?.constructor?.name ?? 'Object';
  if (Array.isArray(value)) {
    return { kind: 'array', constructor: 'Array', size: value.length, summary: `Array(${value.length})` };
  }
  if (value instanceof Date) return { kind: 'date', constructor: 'Date', size: null, summary: value.toISOString() };
  if (value instanceof Map) return { kind: 'map', constructor: 'Map', size: value.size, summary: `Map(${value.size})` };
  if (value instanceof Set) return { kind: 'set', constructor: 'Set', size: value.size, summary: `Set(${value.size})` };
  if (value instanceof Error) {
    return { kind: 'error', constructor: value.name, size: null, summary: `${value.name}: ${value.message}` };
  }
  const keys = Object.keys(value);
  return { kind: 'object', constructor: constructorName, size: keys.length, summary: `${constructorName} {${keys.length}}` };
}

/** Renders a value with circular reference and depth protection. */
export function inspect(value: unknown, options: InspectOptions = {}): string {
  const depth = options.depth ?? DEFAULT_DEPTH;
  const maxEntries = options.maxEntries ?? DEFAULT_MAX_ENTRIES;
  const formatters = options.formatters ?? [];
  const seen = new Set<object>();

  function walk(input: unknown, level: number): string {
    for (const formatter of formatters) {
      if (formatter.match(input)) return formatter.format(input, { depth, maxEntries });
    }
    const description = describe(input);
    if (description.kind === 'array') {
      const items = input as unknown[];
      if (seen.has(items)) return '[Circular]';
      if (level >= depth) return description.summary;
      seen.add(items);
      const shown = items.slice(0, maxEntries).map((item) => walk(item, level + 1));
      if (items.length > maxEntries) shown.push(`... ${items.length - maxEntries} more`);
      seen.delete(items);
      return `[${shown.join(', ')}]`;
    }
    if (description.kind === 'map') {
      const map = input as Map<unknown, unknown>;
      if (seen.has(map)) return '[Circular]';
      if (level >= depth) return description.summary;
      seen.add(map);
      const entries = [...map.entries()];
      const shown = entries.slice(0, maxEntries).map(([key, item]) => `${walk(key, level + 1)} => ${walk(item, level + 1)}`);
      if (entries.length > maxEntries) shown.push(`... ${entries.length - maxEntries} more`);
      seen.delete(map);
      return `Map { ${shown.join(', ')} }`;
    }
    if (description.kind === 'set') {
      const set = input as Set<unknown>;
      if (seen.has(set)) return '[Circular]';
      if (level >= depth) return description.summary;
      seen.add(set);
      const values = [...set.values()];
      const shown = values.slice(0, maxEntries).map((item) => walk(item, level + 1));
      if (values.length > maxEntries) shown.push(`... ${values.length - maxEntries} more`);
      seen.delete(set);
      return `Set { ${shown.join(', ')} }`;
    }
    if (description.kind === 'object') {
      const record = input as Record<string, unknown>;
      if (seen.has(record)) return '[Circular]';
      if (level >= depth) return description.summary;
      seen.add(record);
      const entries = Object.entries(record);
      const shown = entries.slice(0, maxEntries).map(([key, item]) => `${key}: ${walk(item, level + 1)}`);
      if (entries.length > maxEntries) shown.push(`... ${entries.length - maxEntries} more`);
      seen.delete(record);
      const prefix = description.constructor && description.constructor !== 'Object' ? `${description.constructor} ` : '';
      return `${prefix}{ ${shown.join(', ')} }`;
    }
    return description.summary;
  }

  return walk(value, 0);
}

export function createFormatter(name: string, match: (value: unknown) => boolean, format: (value: unknown) => string): ValueFormatter {
  return { name, match, format: (value) => format(value) };
}
