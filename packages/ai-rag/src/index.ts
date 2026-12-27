/**
 * @quoravel/ai-rag
 *
 * Retrieval primitives built on Quoravel's embedding and vector-store contracts.
 * Generation is intentionally delegated to the caller's model/runtime.
 */
import type { EmbeddingService } from '@quoravel/embeddings';
import type {
  VectorMetadata,
  VectorMetadataFilter,
  VectorSearchResult,
  VectorStore,
} from '@quoravel/ai-vector-stores';

export interface RagDocument {
  id: string;
  content: string;
  source?: string;
  metadata?: VectorMetadata;
}
export interface RagChunk {
  id: string;
  documentId: string;
  index: number;
  content: string;
  source?: string;
  metadata?: VectorMetadata;
}
export interface RagChunkOptions {
  chunkSize?: number;
  chunkOverlap?: number;
}
export interface RagPipelineOptions extends RagChunkOptions {
  namespace?: string;
  providerId?: string;
}
export interface RagIngestOptions { signal?: AbortSignal }
export interface RagSearchOptions {
  topK?: number;
  minScore?: number;
  filter?: VectorMetadataFilter;
  namespace?: string;
  signal?: AbortSignal;
}
export interface RagRetrievalResult { chunk: RagChunk; score: number }
export interface RagContext {
  text: string;
  sources: string[];
  results: RagRetrievalResult[];
  truncated: boolean;
}

const DEFAULT_NAMESPACE = 'default';
const RESERVED_METADATA_PREFIX = '__rag';

function validateChunkOptions(options: RagChunkOptions): { chunkSize: number; chunkOverlap: number } {
  const chunkSize = options.chunkSize ?? 1_000;
  const chunkOverlap = options.chunkOverlap ?? 150;
  if (!Number.isSafeInteger(chunkSize) || chunkSize < 1) throw new RangeError('chunkSize harus berupa bilangan bulat positif.');
  if (!Number.isSafeInteger(chunkOverlap) || chunkOverlap < 0 || chunkOverlap >= chunkSize) {
    throw new RangeError('chunkOverlap harus berupa bilangan bulat dari 0 sampai kurang dari chunkSize.');
  }
  return { chunkSize, chunkOverlap };
}

/** Membagi teks secara deterministik dengan overlap dan preferensi batas kata. */
export function chunkText(text: string, options: RagChunkOptions = {}): string[] {
  if (typeof text !== 'string') throw new TypeError('Teks dokumen harus berupa string.');
  const { chunkSize, chunkOverlap } = validateChunkOptions(options);
  const normalized = text.trim();
  if (!normalized) return [];
  const chunks: string[] = [];
  let start = 0;
  while (start < normalized.length) {
    let end = Math.min(start + chunkSize, normalized.length);
    if (end < normalized.length) {
      const boundary = normalized.lastIndexOf(' ', end);
      if (boundary > start + Math.floor(chunkSize / 2)) end = boundary;
    }
    const chunk = normalized.slice(start, end).trim();
    if (chunk) chunks.push(chunk);
    if (end >= normalized.length) break;
    start = Math.max(start + 1, end - chunkOverlap);
    while (start < normalized.length && normalized[start] === ' ') start += 1;
  }
  return chunks;
}

function validateDocument(document: RagDocument): void {
  if (!document || typeof document.id !== 'string' || !document.id.trim()) {
    throw new TypeError('ID dokumen RAG harus berupa string yang tidak kosong.');
  }
  if (typeof document.content !== 'string' || !document.content.trim()) {
    throw new TypeError(`Konten dokumen "${document.id}" tidak boleh kosong.`);
  }
  if (document.source !== undefined && (typeof document.source !== 'string' || !document.source.trim())) {
    throw new TypeError('Source dokumen harus berupa string yang tidak kosong jika diberikan.');
  }
  for (const key of Object.keys(document.metadata ?? {})) {
    if (key.startsWith(RESERVED_METADATA_PREFIX)) throw new TypeError(`Key metadata menggunakan prefix reserved: ${key}`);
  }
}

function throwIfAborted(signal?: AbortSignal): void {
  if (signal?.aborted) {
    const error = new Error('Operasi RAG dibatalkan.');
    error.name = 'AbortError';
    throw error;
  }
}
function chunkId(documentId: string, index: number): string {
  return `${encodeURIComponent(documentId)}::${index}`;
}

export class RagPipeline {
  private readonly namespace: string;
  private readonly providerId: string | undefined;
  private readonly chunkOptions: { chunkSize: number; chunkOverlap: number };

  constructor(
    private readonly store: VectorStore,
    private readonly embeddings: EmbeddingService,
    options: RagPipelineOptions = {},
  ) {
    this.namespace = options.namespace ?? DEFAULT_NAMESPACE;
    if (!this.namespace.trim()) throw new TypeError('Namespace RAG tidak boleh kosong.');
    this.providerId = options.providerId;
    this.chunkOptions = validateChunkOptions(options);
  }

  async ingest(documents: readonly RagDocument[], options: RagIngestOptions = {}): Promise<{ documents: number; chunks: number }> {
    if (!Array.isArray(documents)) throw new TypeError('Dokumen RAG harus berupa array.');
    throwIfAborted(options.signal);
    const seen = new Set<string>();
    const chunks: RagChunk[] = [];
    for (const document of documents) {
      validateDocument(document);
      if (seen.has(document.id)) throw new TypeError(`ID dokumen duplikat: ${document.id}`);
      seen.add(document.id);
      chunkText(document.content, this.chunkOptions).forEach((content, index) => {
        chunks.push({
          id: chunkId(document.id, index),
          documentId: document.id,
          index,
          content,
          ...(document.source === undefined ? {} : { source: document.source }),
          ...(document.metadata === undefined ? {} : { metadata: document.metadata }),
        });
      });
    }
    if (chunks.length === 0) return { documents: documents.length, chunks: 0 };
    throwIfAborted(options.signal);
    const vectors = await this.embeddings.embed(chunks.map((chunk) => chunk.content), this.providerId, { ...(options.signal === undefined ? {} : { signal: options.signal }) });
    if (vectors.length !== chunks.length) throw new Error('Jumlah embedding tidak sesuai dengan jumlah chunk.');
    throwIfAborted(options.signal);
    await this.store.upsert(chunks.map((chunk, index) => ({
      id: chunk.id,
      namespace: this.namespace,
      vector: vectors[index]!,
      metadata: {
        ...(chunk.metadata ?? {}),
        __ragDocumentId: chunk.documentId,
        __ragChunkIndex: chunk.index,
        __ragContent: chunk.content,
        ...(chunk.source === undefined ? {} : { __ragSource: chunk.source }),
      },
    })));
    return { documents: documents.length, chunks: chunks.length };
  }

  async retrieve(query: string, options: RagSearchOptions = {}): Promise<RagRetrievalResult[]> {
    if (typeof query !== 'string' || !query.trim()) throw new TypeError('Query RAG tidak boleh kosong.');
    throwIfAborted(options.signal);
    const [vector] = await this.embeddings.embed([query], this.providerId, { ...(options.signal === undefined ? {} : { signal: options.signal }) });
    throwIfAborted(options.signal);
    if (!vector) throw new Error('Provider embedding tidak menghasilkan vektor query.');
    const results = await this.store.search({
      vector,
      namespace: options.namespace ?? this.namespace,
      ...(options.topK === undefined ? {} : { topK: options.topK }),
      ...(options.minScore === undefined ? {} : { minScore: options.minScore }),
      ...(options.filter === undefined ? {} : { filter: options.filter }),
    });
    return results.map((result) => this.toRetrievalResult(result));
  }

  buildContext(results: readonly RagRetrievalResult[], maxChars = 8_000): RagContext {
    if (!Number.isSafeInteger(maxChars) || maxChars < 1) throw new RangeError('maxChars harus berupa bilangan bulat positif.');
    const sections: string[] = [];
    const sources = new Set<string>();
    let remaining = maxChars;
    let truncated = false;
    for (const result of results) {
      if (remaining <= 0) { truncated = true; break; }
      const source = result.chunk.source;
      if (source) sources.add(source);
      const separator = sections.length ? '\n\n' : '';
      let heading = source ? `[Source: ${source}]\n` : '';
      let available = remaining - separator.length - heading.length;
      if (available <= 0 && heading) {
        heading = '';
        available = remaining - separator.length;
      }
      if (available <= 0) { truncated = true; break; }
      const content = result.chunk.content.slice(0, available);
      if (content.length < result.chunk.content.length) truncated = true;
      const section = separator + heading + content;
      sections.push(section);
      remaining -= section.length;
      if (truncated) break;
    }
    return { text: sections.join(''), sources: [...sources], results: [...results], truncated };
  }

  private toRetrievalResult(result: VectorSearchResult): RagRetrievalResult {
    const metadata = result.metadata ?? {};
    const documentId = metadata.__ragDocumentId;
    const content = metadata.__ragContent;
    const index = metadata.__ragChunkIndex;
    if (typeof documentId !== 'string' || typeof content !== 'string' || typeof index !== 'number') {
      throw new TypeError('Metadata hasil vector store tidak sesuai kontrak RAG.');
    }
    const source = metadata.__ragSource;
    const documentMetadata: Record<string, VectorMetadata[string]> = {};
    for (const [key, value] of Object.entries(metadata)) {
      if (!key.startsWith(RESERVED_METADATA_PREFIX)) documentMetadata[key] = value;
    }
    return {
      chunk: {
        id: result.id,
        documentId,
        index,
        content,
        ...(typeof source === 'string' ? { source } : {}),
        ...(Object.keys(documentMetadata).length ? { metadata: documentMetadata } : {}),
      },
      score: result.score,
    };
  }
}

export function createRagPipeline(store: VectorStore, embeddings: EmbeddingService, options: RagPipelineOptions = {}): RagPipeline {
  return new RagPipeline(store, embeddings, options);
}
