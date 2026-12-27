/**
 * @quoravel/ai-vector-stores
 *
 * Provider-agnostic vector storage contracts with a deterministic in-memory
 * implementation. Database and hosted adapters can implement VectorStore
 * without becoming mandatory dependencies of the AI ecosystem.
 */

export type VectorPrimitive = string | number | boolean | null;
export type VectorMetadataValue = VectorPrimitive | readonly VectorMetadataValue[] | { readonly [key: string]: VectorMetadataValue };
export type VectorMetadata = Readonly<Record<string, VectorMetadataValue>>;

/** Scalar equality or membership in a list; multiple fields are ANDed. */
export type VectorMetadataFilter = Readonly<Record<string, VectorPrimitive | readonly VectorPrimitive[]>>;

export interface VectorRecord {
  id: string;
  vector: readonly number[];
  metadata?: VectorMetadata;
  /** Logical partition. Defaults to "default". */
  namespace?: string;
}

export interface VectorSearchOptions {
  vector: readonly number[];
  namespace?: string;
  /** Maximum results. Defaults to 5. */
  topK?: number;
  /** Inclusive cosine-similarity threshold in [-1, 1]. */
  minScore?: number;
  /** All supplied metadata fields must match. */
  filter?: VectorMetadataFilter;
}

export interface VectorSearchResult extends VectorRecord {
  score: number;
}

export interface VectorStore {
  /** Insert or replace records. A batch is validated before any record is written. */
  upsert(records: readonly VectorRecord[]): Promise<void>;
  get(id: string, namespace?: string): Promise<VectorRecord | undefined>;
  delete(id: string, namespace?: string): Promise<boolean>;
  deleteNamespace(namespace: string): Promise<number>;
  search(options: VectorSearchOptions): Promise<VectorSearchResult[]>;
  count(namespace?: string): Promise<number>;
}

interface StoredVector {
  id: string;
  vector: number[];
  metadata?: VectorMetadata;
  namespace: string;
}

const DEFAULT_NAMESPACE = 'default';
const DEFAULT_TOP_K = 5;

function validateNamespace(namespace: string): string {
  if (typeof namespace !== 'string' || namespace.trim().length === 0) {
    throw new TypeError('Namespace vector harus berupa string yang tidak kosong.');
  }
  return namespace;
}

function validateId(id: string): string {
  if (typeof id !== 'string' || id.trim().length === 0) {
    throw new TypeError('ID vector harus berupa string yang tidak kosong.');
  }
  return id;
}

function cloneMetadataValue(value: unknown, seen: Set<object>): VectorMetadataValue {
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return value;
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new TypeError('Metadata vector tidak boleh berisi angka non-finite.');
    return value;
  }
  if (typeof value !== 'object') throw new TypeError('Metadata vector harus berupa nilai JSON.');
  if (seen.has(value)) throw new TypeError('Metadata vector tidak boleh memiliki referensi siklik.');
  seen.add(value);
  try {
    if (Array.isArray(value)) return value.map((item) => cloneMetadataValue(item, seen));
    const prototype = Object.getPrototypeOf(value);
    if (prototype !== Object.prototype && prototype !== null) {
      throw new TypeError('Metadata vector hanya menerima object biasa.');
    }
    const output: Record<string, VectorMetadataValue> = {};
    for (const [key, item] of Object.entries(value)) {
      if (key === '__proto__' || key === 'prototype' || key === 'constructor') {
        throw new TypeError(`Key metadata tidak diizinkan: ${key}`);
      }
      output[key] = cloneMetadataValue(item, seen);
    }
    return output;
  } finally {
    seen.delete(value);
  }
}

function cloneMetadata(metadata: VectorMetadata | undefined): VectorMetadata | undefined {
  if (metadata === undefined) return undefined;
  const cloned = cloneMetadataValue(metadata, new Set());
  if (typeof cloned !== 'object' || cloned === null || Array.isArray(cloned)) {
    throw new TypeError('Metadata vector harus berupa object.');
  }
  return cloned as VectorMetadata;
}

function validateVector(vector: readonly number[], label: string): number[] {
  if (!Array.isArray(vector) || vector.length === 0 ||
      vector.some((value) => typeof value !== 'number' || !Number.isFinite(value))) {
    throw new TypeError(`${label} harus berupa array angka finite dan tidak kosong.`);
  }
  return [...vector];
}

function cosineSimilarity(left: readonly number[], right: readonly number[]): number {
  if (left.length !== right.length) {
    throw new RangeError(`Dimensi vector berbeda: ${left.length} dan ${right.length}.`);
  }
  let dot = 0;
  let leftNorm = 0;
  let rightNorm = 0;
  for (let index = 0; index < left.length; index += 1) {
    const a = left[index] ?? 0;
    const b = right[index] ?? 0;
    dot += a * b;
    leftNorm += a * a;
    rightNorm += b * b;
  }
  const denominator = Math.sqrt(leftNorm) * Math.sqrt(rightNorm);
  if (denominator === 0) return 0;
  return Math.max(-1, Math.min(1, dot / denominator));
}

function matchesFilter(metadata: VectorMetadata | undefined, filter: VectorMetadataFilter | undefined): boolean {
  if (filter === undefined) return true;
  for (const [key, expected] of Object.entries(filter)) {
    const actual = metadata?.[key];
    if (Array.isArray(expected)) {
      if (!expected.some((candidate) => Object.is(candidate, actual))) return false;
    } else if (!Object.is(actual, expected)) {
      return false;
    }
  }
  return true;
}

function cloneRecord(record: StoredVector): VectorRecord {
  return {
    id: record.id,
    vector: [...record.vector],
    namespace: record.namespace,
    ...(record.metadata === undefined ? {} : { metadata: cloneMetadata(record.metadata)! }),
  };
}

/** In-memory reference implementation; suitable for tests and single-process workloads. */
export class InMemoryVectorStore implements VectorStore {
  private readonly records = new Map<string, StoredVector[]>();
  private readonly dimensions = new Map<string, number>();

  async upsert(records: readonly VectorRecord[]): Promise<void> {
    if (!Array.isArray(records)) throw new TypeError('Batch vector harus berupa array.');
    const prepared: StoredVector[] = [];
    const seen = new Set<string>();
    const batchDimensions = new Map<string, number>();

    for (const input of records) {
      if (!input || typeof input !== 'object') throw new TypeError('Record vector tidak valid.');
      const id = validateId(input.id);
      const namespace = validateNamespace(input.namespace ?? DEFAULT_NAMESPACE);
      const vector = validateVector(input.vector, 'Vector');
      const key = `${namespace}\u0000${id}`;
      if (seen.has(key)) throw new TypeError(`ID vector duplikat dalam batch: ${id}`);
      seen.add(key);
      const expected = this.dimensions.get(namespace) ?? batchDimensions.get(namespace);
      if (expected !== undefined && vector.length !== expected) {
        throw new RangeError(`Dimensi vector namespace "${namespace}" harus ${expected}, diterima ${vector.length}.`);
      }
      batchDimensions.set(namespace, vector.length);
      prepared.push({
        id,
        namespace,
        vector,
        ...(input.metadata === undefined ? {} : { metadata: cloneMetadata(input.metadata)! }),
      });
    }

    for (const [namespace, dimension] of batchDimensions) this.dimensions.set(namespace, dimension);
    for (const record of prepared) {
      const namespaceRecords = this.records.get(record.namespace) ?? [];
      const index = namespaceRecords.findIndex((item) => item.id === record.id);
      if (index === -1) namespaceRecords.push(record);
      else namespaceRecords[index] = record;
      this.records.set(record.namespace, namespaceRecords);
    }
  }

  async get(id: string, namespace = DEFAULT_NAMESPACE): Promise<VectorRecord | undefined> {
    validateId(id);
    validateNamespace(namespace);
    const record = this.records.get(namespace)?.find((item) => item.id === id);
    return record ? cloneRecord(record) : undefined;
  }

  async delete(id: string, namespace = DEFAULT_NAMESPACE): Promise<boolean> {
    validateId(id);
    validateNamespace(namespace);
    const entries = this.records.get(namespace);
    if (!entries) return false;
    const index = entries.findIndex((item) => item.id === id);
    if (index === -1) return false;
    entries.splice(index, 1);
    if (entries.length === 0) {
      this.records.delete(namespace);
      this.dimensions.delete(namespace);
    }
    return true;
  }

  async deleteNamespace(namespace: string): Promise<number> {
    validateNamespace(namespace);
    const removed = this.records.get(namespace)?.length ?? 0;
    this.records.delete(namespace);
    this.dimensions.delete(namespace);
    return removed;
  }

  async search(options: VectorSearchOptions): Promise<VectorSearchResult[]> {
    if (!options || typeof options !== 'object') throw new TypeError('Opsi pencarian vector tidak valid.');
    const namespace = validateNamespace(options.namespace ?? DEFAULT_NAMESPACE);
    const query = validateVector(options.vector, 'Query vector');
    const topK = options.topK ?? DEFAULT_TOP_K;
    const minScore = options.minScore ?? -1;
    if (!Number.isSafeInteger(topK) || topK < 1) throw new RangeError('topK harus bilangan bulat positif.');
    if (!Number.isFinite(minScore) || minScore < -1 || minScore > 1) {
      throw new RangeError('minScore harus finite dalam rentang -1 sampai 1.');
    }
    const expected = this.dimensions.get(namespace);
    if (expected !== undefined && query.length !== expected) {
      throw new RangeError(`Dimensi query namespace "${namespace}" harus ${expected}, diterima ${query.length}.`);
    }
    const results: VectorSearchResult[] = [];
    for (const record of this.records.get(namespace) ?? []) {
      if (!matchesFilter(record.metadata, options.filter)) continue;
      const score = cosineSimilarity(query, record.vector);
      if (score >= minScore) results.push({ ...cloneRecord(record), score });
    }
    return results
      .sort((left, right) => right.score - left.score || left.id.localeCompare(right.id))
      .slice(0, topK);
  }

  async count(namespace?: string): Promise<number> {
    if (namespace !== undefined) {
      validateNamespace(namespace);
      return this.records.get(namespace)?.length ?? 0;
    }
    let total = 0;
    for (const records of this.records.values()) total += records.length;
    return total;
  }
}

export function createInMemoryVectorStore(): InMemoryVectorStore {
  return new InMemoryVectorStore();
}
