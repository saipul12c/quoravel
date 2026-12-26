/**
 * @quoravel/ai-memory
 *
 * In-process conversation memory with scoped retrieval, expiry, tagging and
 * portable snapshots. Persistence is provided through an adapter contract.
 */

export type MemoryRole = 'system' | 'user' | 'assistant' | 'tool';

export interface MemoryScope {
  tenantId?: string;
  userId?: string;
  agentId?: string;
}

export interface MemoryEntry {
  id: string;
  role: MemoryRole;
  content: string;
  createdAt: number;
  importance: number;
  metadata?: Readonly<Record<string, unknown>>;
  tags?: readonly string[];
  scope?: Readonly<MemoryScope>;
  expiresAt?: number;
}

export interface AddMemoryInput {
  role: MemoryRole;
  content: string;
  /** 0..1, default `0.5`. */
  importance?: number;
  metadata?: Readonly<Record<string, unknown>>;
  tags?: readonly string[];
  scope?: Readonly<MemoryScope>;
  /** Absolute Unix timestamp in milliseconds. */
  expiresAt?: number;
  /** Relative lifetime in milliseconds; mutually exclusive with expiresAt. */
  ttlMs?: number;
}

export interface SearchOptions {
  limit?: number;
  minScore?: number;
  role?: MemoryRole;
  tags?: readonly string[];
  scope?: Readonly<MemoryScope>;
  /** Include expired entries. Defaults to false. */
  includeExpired?: boolean;
}

export interface ScoredMemory {
  entry: MemoryEntry;
  score: number;
}

export interface MemoryStore {
  add(input: AddMemoryInput): MemoryEntry;
  get(id: string): MemoryEntry | undefined;
  all(): MemoryEntry[];
  search(query: string, options?: SearchOptions): ScoredMemory[];
  clear(): void;
}

/** Adapter contract for durable storage; implementations own database details. */
export interface MemoryPersistenceAdapter {
  load(): Promise<readonly MemoryEntry[]>;
  save(entry: MemoryEntry): Promise<void>;
  remove(id: string): Promise<void>;
  clear(): Promise<void>;
}

export interface MemorySnapshot {
  version: 1;
  exportedAt: number;
  entries: MemoryEntry[];
}

const DEFAULT_IMPORTANCE = 0.5;
const DEFAULT_LIMIT = 5;

function tokenize(text: string): string[] {
  return text.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((token) => token.length > 1);
}

function clamp(value: number): number {
  return Math.min(1, Math.max(0, value));
}

function cloneValue(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(cloneValue);
  if (value instanceof Date) return new Date(value.getTime());
  if (typeof value === 'object' && value !== null) {
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, cloneValue(item)]));
  }
  return value;
}

function cloneEntry(entry: MemoryEntry): MemoryEntry {
  return {
    ...entry,
    ...(entry.metadata === undefined ? {} : { metadata: cloneValue(entry.metadata) as Readonly<Record<string, unknown>> }),
    ...(entry.tags === undefined ? {} : { tags: [...entry.tags] }),
    ...(entry.scope === undefined ? {} : { scope: { ...entry.scope } }),
  };
}

function matchesScope(entry: MemoryEntry, scope?: Readonly<MemoryScope>): boolean {
  if (!scope) return true;
  const entryScope = entry.scope ?? {};
  return Object.entries(scope).every(([key, value]) => entryScope[key as keyof MemoryScope] === value);
}

function validateEntry(value: unknown): value is MemoryEntry {
  if (typeof value !== 'object' || value === null) return false;
  const entry = value as Partial<MemoryEntry>;
  return typeof entry.id === 'string' && entry.id.length > 0
    && ['system', 'user', 'assistant', 'tool'].includes(String(entry.role))
    && typeof entry.content === 'string'
    && Number.isFinite(entry.createdAt)
    && Number.isFinite(entry.importance)
    && (entry.expiresAt === undefined || Number.isFinite(entry.expiresAt))
    && (entry.tags === undefined || (Array.isArray(entry.tags) && entry.tags.every((tag) => typeof tag === 'string')));
}

export class InMemoryMemory implements MemoryStore {
  private readonly entries = new Map<string, MemoryEntry>();
  private nextId = 1;

  constructor(private readonly capacity = 100) {
    if (!Number.isSafeInteger(capacity) || capacity <= 0) {
      throw new RangeError('Kapasitas memory harus berupa bilangan bulat positif.');
    }
  }

  add(input: AddMemoryInput): MemoryEntry {
    if (typeof input.content !== 'string') throw new TypeError('Konten memory harus berupa string.');
    if (!['system', 'user', 'assistant', 'tool'].includes(input.role)) throw new TypeError('Role memory tidak valid.');
    if (input.ttlMs !== undefined && (!Number.isFinite(input.ttlMs) || input.ttlMs <= 0)) {
      throw new RangeError('TTL memory harus berupa angka positif.');
    }
    if (input.ttlMs !== undefined && input.expiresAt !== undefined) {
      throw new TypeError('Gunakan ttlMs atau expiresAt, bukan keduanya.');
    }
    if (input.expiresAt !== undefined && !Number.isFinite(input.expiresAt)) {
      throw new RangeError('expiresAt memory harus berupa timestamp finite.');
    }
    const importance = input.importance ?? DEFAULT_IMPORTANCE;
    if (!Number.isFinite(importance)) throw new RangeError('Importance memory harus berupa angka finite.');
    const entry: MemoryEntry = {
      id: `mem-${this.nextId++}`,
      role: input.role,
      content: input.content,
      createdAt: Date.now(),
      importance: clamp(importance),
      ...(input.metadata === undefined ? {} : { metadata: input.metadata }),
      ...(input.tags === undefined ? {} : { tags: [...new Set(input.tags)] }),
      ...(input.scope === undefined ? {} : { scope: { ...input.scope } }),
      ...(input.expiresAt !== undefined ? { expiresAt: input.expiresAt } : {}),
      ...(input.ttlMs !== undefined ? { expiresAt: Date.now() + input.ttlMs } : {}),
    };
    this.entries.set(entry.id, cloneEntry(entry));
    this.trim();
    return cloneEntry(entry);
  }

  get(id: string): MemoryEntry | undefined {
    this.purgeExpired();
    const entry = this.entries.get(id);
    return entry ? cloneEntry(entry) : undefined;
  }

  all(): MemoryEntry[] {
    this.purgeExpired();
    return [...this.entries.values()].map(cloneEntry);
  }

  /** Keyword score (70%) plus importance (30%), filtered by scope and tags. */
  search(query: string, options: SearchOptions = {}): ScoredMemory[] {
    const limit = options.limit ?? DEFAULT_LIMIT;
    const minScore = options.minScore ?? 0;
    if (!Number.isSafeInteger(limit) || limit < 0) throw new RangeError('Limit pencarian memory harus bilangan bulat non-negatif.');
    if (!Number.isFinite(minScore)) throw new RangeError('MinScore pencarian memory harus berupa angka finite.');
    if (!options.includeExpired) this.purgeExpired();
    const queryTokens = new Set(tokenize(query));
    if (queryTokens.size === 0) return [];
    const requiredTags = options.tags ?? [];
    const now = Date.now();
    const scored: ScoredMemory[] = [];
    for (const entry of this.entries.values()) {
      if (!options.includeExpired && entry.expiresAt !== undefined && entry.expiresAt <= now) continue;
      if (options.role !== undefined && entry.role !== options.role) continue;
      if (!matchesScope(entry, options.scope)) continue;
      if (requiredTags.some((tag) => !entry.tags?.includes(tag))) continue;
      const tokens = new Set(tokenize(entry.content));
      let overlap = 0;
      for (const token of queryTokens) if (tokens.has(token)) overlap += 1;
      if (overlap === 0) continue;
      const score = (overlap / queryTokens.size) * 0.7 + entry.importance * 0.3;
      if (score >= minScore) scored.push({ entry: cloneEntry(entry), score });
    }
    return scored.sort((a, b) => b.score - a.score || b.entry.createdAt - a.entry.createdAt).slice(0, limit);
  }

  clear(): void {
    this.entries.clear();
  }

  /** Remove expired entries and return the number removed. */
  purgeExpired(now = Date.now()): number {
    let removed = 0;
    for (const [id, entry] of this.entries) {
      if (entry.expiresAt !== undefined && entry.expiresAt <= now) {
        this.entries.delete(id);
        removed += 1;
      }
    }
    return removed;
  }

  /** Replace current contents with validated entries, useful when restoring persistence. */
  restore(entries: readonly MemoryEntry[]): void {
    const incoming = new Map<string, MemoryEntry>();
    for (const entry of entries) {
      if (!validateEntry(entry)) throw new TypeError('Snapshot memory berisi entri yang tidak valid.');
      if (incoming.has(entry.id)) throw new TypeError(`ID memory duplikat: ${entry.id}`);
      incoming.set(entry.id, cloneEntry(entry));
    }
    if (incoming.size > this.capacity) throw new RangeError('Snapshot melebihi kapasitas memory.');
    this.entries.clear();
    for (const [id, entry] of incoming) this.entries.set(id, entry);
    const numericIds = [...incoming.keys()].map((id) => /^mem-(\d+)$/.exec(id)).filter(Boolean).map((match) => Number(match![1]));
    this.nextId = Math.max(0, ...numericIds) + 1;
    this.purgeExpired();
  }

  private trim(): void {
    if (this.entries.size <= this.capacity) return;
    const ranked = [...this.entries.values()].sort((a, b) => b.importance - a.importance || b.createdAt - a.createdAt);
    for (const entry of ranked.slice(this.capacity)) this.entries.delete(entry.id);
  }
}

export function createMemory(capacity = 100): InMemoryMemory {
  return new InMemoryMemory(capacity);
}

export function exportMemory(memory: MemoryStore): MemorySnapshot {
  return { version: 1, exportedAt: Date.now(), entries: memory.all().map(cloneEntry) };
}

export function importMemory(snapshot: unknown, capacity = 100): InMemoryMemory {
  if (typeof snapshot !== 'object' || snapshot === null || (snapshot as Partial<MemorySnapshot>).version !== 1
    || !Array.isArray((snapshot as Partial<MemorySnapshot>).entries)) {
    throw new TypeError('Format snapshot memory tidak didukung.');
  }
  const memory = createMemory(capacity);
  memory.restore((snapshot as MemorySnapshot).entries);
  return memory;
}

/** Restore a store from an adapter. Writes remain explicit through the adapter contract. */
export async function createMemoryFromPersistence(
  adapter: MemoryPersistenceAdapter,
  capacity = 100,
): Promise<InMemoryMemory> {
  const memory = createMemory(capacity);
  memory.restore(await adapter.load());
  return memory;
}
