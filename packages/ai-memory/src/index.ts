/**
 * @quoravel/ai-memory
 *
 * Conversation memory with keyword search, importance weighting and a
 * bounded capacity. The default store is in-process; implement `MemoryStore`
 * to plug in a database or vector store.
 */

export type MemoryRole = 'system' | 'user' | 'assistant' | 'tool';

export interface MemoryEntry {
  id: string;
  role: MemoryRole;
  content: string;
  createdAt: number;
  importance: number;
  metadata?: Readonly<Record<string, unknown>>;
}

export interface AddMemoryInput {
  role: MemoryRole;
  content: string;
  /** 0..1, default `0.5`. */
  importance?: number;
  metadata?: Readonly<Record<string, unknown>>;
}

export interface SearchOptions {
  limit?: number;
  minScore?: number;
  role?: MemoryRole;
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

const DEFAULT_IMPORTANCE = 0.5;
const DEFAULT_LIMIT = 5;

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((token) => token.length > 1);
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
  };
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
    const importance = input.importance ?? DEFAULT_IMPORTANCE;
    if (!Number.isFinite(importance)) throw new RangeError('Importance memory harus berupa angka finite.');
    const entry: MemoryEntry = {
      id: `mem-${this.nextId++}`,
      role: input.role,
      content: input.content,
      createdAt: Date.now(),
      importance: clamp(importance),
      ...(input.metadata === undefined ? {} : { metadata: input.metadata }),
    };
    this.entries.set(entry.id, cloneEntry(entry));
    this.trim();
    return cloneEntry(entry);
  }

  get(id: string): MemoryEntry | undefined {
    const entry = this.entries.get(id);
    return entry ? cloneEntry(entry) : undefined;
  }

  all(): MemoryEntry[] {
    return [...this.entries.values()].map(cloneEntry);
  }

  /** Skor = kemiripan kata kunci (70%) + importance (30%). */
  search(query: string, options: SearchOptions = {}): ScoredMemory[] {
    const queryTokens = new Set(tokenize(query));
    if (queryTokens.size === 0) return [];
    const limit = options.limit ?? DEFAULT_LIMIT;
    const minScore = options.minScore ?? 0;
    if (!Number.isSafeInteger(limit) || limit < 0) throw new RangeError('Limit pencarian memory harus bilangan bulat non-negatif.');
    if (!Number.isFinite(minScore)) throw new RangeError('MinScore pencarian memory harus berupa angka finite.');
    const scored: ScoredMemory[] = [];
    for (const entry of this.entries.values()) {
      if (options.role !== undefined && entry.role !== options.role) continue;
      const tokens = new Set(tokenize(entry.content));
      let overlap = 0;
      for (const token of queryTokens) if (tokens.has(token)) overlap += 1;
      if (overlap === 0) continue;
      const score = (overlap / queryTokens.size) * 0.7 + entry.importance * 0.3;
      if (score >= minScore) scored.push({ entry: cloneEntry(entry), score });
    }
    return scored
      .sort((a, b) => b.score - a.score || b.entry.createdAt - a.entry.createdAt)
      .slice(0, limit);
  }

  clear(): void {
    this.entries.clear();
  }

  /** Menyimpan entri terbaru dan terpenting saat kapasitas terlampaui. */
  private trim(): void {
    if (this.entries.size <= this.capacity) return;
    const ranked = this.all().sort((a, b) => b.importance - a.importance || b.createdAt - a.createdAt);
    for (const entry of ranked.slice(this.capacity)) this.entries.delete(entry.id);
  }
}

export function createMemory(capacity = 100): InMemoryMemory {
  return new InMemoryMemory(capacity);
}
