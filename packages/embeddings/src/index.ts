/**
 * @quoravel/embeddings
 *
 * Provider-agnostic embedding generation plus vector helpers: cosine
 * similarity, normalization and nearest-neighbour lookup.
 */

export type EmbeddingVector = readonly number[];

export interface EmbeddingProvider {
  readonly id: string;
  readonly dimensions: number;
  embed(texts: readonly string[]): Promise<readonly EmbeddingVector[]>;
}

export interface EmbeddingCandidate {
  text: string;
  vector: EmbeddingVector;
}

export interface EmbeddingMatch {
  text: string;
  score: number;
  index: number;
}

export type EmbeddingErrorCode = 'no-provider' | 'dimension-mismatch' | 'empty-input';

export class EmbeddingError extends Error {
  constructor(message: string, readonly code: EmbeddingErrorCode) {
    super(message);
    this.name = 'EmbeddingError';
  }
}

function assertSameDimensions(a: EmbeddingVector, b: EmbeddingVector): void {
  if (a.length !== b.length) {
    throw new EmbeddingError(`Dimensi vektor berbeda: ${a.length} vs ${b.length}.`, 'dimension-mismatch');
  }
}

export function dotProduct(a: EmbeddingVector, b: EmbeddingVector): number {
  assertSameDimensions(a, b);
  let total = 0;
  for (let index = 0; index < a.length; index += 1) {
    total += (a[index] ?? 0) * (b[index] ?? 0);
  }
  return total;
}

export function magnitude(vector: EmbeddingVector): number {
  return Math.sqrt(dotProduct(vector, vector));
}

export function normalize(vector: EmbeddingVector): number[] {
  const length = magnitude(vector);
  return length === 0 ? vector.map(() => 0) : vector.map((value) => value / length);
}

export function cosineSimilarity(a: EmbeddingVector, b: EmbeddingVector): number {
  assertSameDimensions(a, b);
  const denominator = magnitude(a) * magnitude(b);
  return denominator === 0 ? 0 : dotProduct(a, b) / denominator;
}

/** Mengurutkan kandidat berdasarkan kemiripan kosinus terhadap `query`. */
export function nearestNeighbours(
  query: EmbeddingVector,
  candidates: readonly EmbeddingCandidate[],
  limit = 5,
): EmbeddingMatch[] {
  return candidates
    .map((candidate, index) => ({
      text: candidate.text,
      score: cosineSimilarity(query, candidate.vector),
      index,
    }))
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
}

export class EmbeddingService {
  private readonly providers = new Map<string, EmbeddingProvider>();

  register(provider: EmbeddingProvider): this {
    if (provider.dimensions <= 0) {
      throw new EmbeddingError('Dimensi provider harus > 0.', 'dimension-mismatch');
    }
    this.providers.set(provider.id, provider);
    return this;
  }

  get(id: string): EmbeddingProvider | undefined {
    return this.providers.get(id);
  }

  list(): EmbeddingProvider[] {
    return [...this.providers.values()];
  }

  /** Embeds texts with the given provider, or the first registered one. */
  async embed(texts: readonly string[], providerId?: string): Promise<readonly EmbeddingVector[]> {
    if (texts.length === 0) return [];
    const provider = providerId === undefined ? this.firstProvider() : this.requireProvider(providerId);
    return provider.embed(texts);
  }

  private firstProvider(): EmbeddingProvider {
    for (const provider of this.providers.values()) return provider;
    throw new EmbeddingError('Belum ada provider embedding yang terdaftar.', 'no-provider');
  }

  private requireProvider(id: string): EmbeddingProvider {
    const provider = this.providers.get(id);
    if (!provider) throw new EmbeddingError(`Provider embedding "${id}" tidak terdaftar.`, 'no-provider');
    return provider;
  }
}

export function createEmbeddingService(providers: readonly EmbeddingProvider[] = []): EmbeddingService {
  const service = new EmbeddingService();
  for (const provider of providers) service.register(provider);
  return service;
}
