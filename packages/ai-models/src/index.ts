/**
 * @quoravel/ai-models
 *
 * Provider-agnostic model metadata, capability filtering and cost estimation.
 * Provider execution remains the responsibility of ai-core/provider adapters.
 */

export const MODEL_CAPABILITIES = [
  'chat', 'completion', 'tools', 'vision', 'embedding', 'reasoning',
] as const;

export type ModelCapability = (typeof MODEL_CAPABILITIES)[number];

export interface ModelPricing {
  /** USD per one million input tokens. */
  inputPerMillion: number;
  /** USD per one million output tokens. */
  outputPerMillion: number;
}

export interface ModelInfo {
  id: string;
  provider: string;
  contextWindow: number;
  maxOutputTokens: number;
  capabilities: readonly ModelCapability[];
  pricing?: ModelPricing;
}

export interface TokenUsageLike {
  inputTokens: number;
  outputTokens: number;
}

export interface ModelFilter {
  provider?: string;
  capability?: ModelCapability;
  minContextWindow?: number;
}

const capabilitySet: ReadonlySet<string> = new Set(MODEL_CAPABILITIES);

function validateTokenCount(value: number, label: string): void {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new RangeError(`${label} harus berupa bilangan bulat aman non-negatif.`);
  }
}

function validateUsage(usage: TokenUsageLike): void {
  if (!usage || typeof usage !== 'object') {
    throw new TypeError('Penggunaan token wajib berupa objek.');
  }
  validateTokenCount(usage.inputTokens, 'inputTokens');
  validateTokenCount(usage.outputTokens, 'outputTokens');
}

function validateModel(model: ModelInfo): void {
  if (!model || typeof model !== 'object') throw new TypeError('Metadata model wajib berupa objek.');
  if (typeof model.id !== 'string' || !model.id.trim() || model.id !== model.id.trim()) {
    throw new TypeError('Id model wajib berupa string non-kosong tanpa spasi di tepi.');
  }
  if (typeof model.provider !== 'string' || !model.provider.trim() || model.provider !== model.provider.trim()) {
    throw new TypeError(`Provider untuk "${model.id}" wajib berupa string non-kosong.`);
  }
  if (!Number.isSafeInteger(model.contextWindow) || model.contextWindow <= 0) {
    throw new RangeError(`contextWindow untuk "${model.id}" harus berupa bilangan bulat positif.`);
  }
  if (!Number.isSafeInteger(model.maxOutputTokens) || model.maxOutputTokens <= 0 ||
      model.maxOutputTokens > model.contextWindow) {
    throw new RangeError(`maxOutputTokens untuk "${model.id}" harus positif dan tidak melebihi contextWindow.`);
  }
  if (!Array.isArray(model.capabilities) ||
      model.capabilities.some((capability) => typeof capability !== 'string' || !capabilitySet.has(capability))) {
    throw new TypeError(`Capabilities untuk "${model.id}" tidak valid.`);
  }
  if (new Set(model.capabilities).size !== model.capabilities.length) {
    throw new TypeError(`Capabilities untuk "${model.id}" tidak boleh duplikat.`);
  }
  if (model.pricing !== undefined) {
    const { inputPerMillion, outputPerMillion } = model.pricing;
    if (!model.pricing || !Number.isFinite(inputPerMillion) || inputPerMillion < 0 ||
        !Number.isFinite(outputPerMillion) || outputPerMillion < 0) {
      throw new RangeError(`Pricing untuk "${model.id}" harus finite dan non-negatif.`);
    }
  }
}

function cloneModel(model: ModelInfo): ModelInfo {
  return {
    ...model,
    capabilities: [...model.capabilities],
    ...(model.pricing ? { pricing: { ...model.pricing } } : {}),
  };
}

function validateFilter(filter: ModelFilter): void {
  if (!filter || typeof filter !== 'object') throw new TypeError('Filter model harus berupa objek.');
  if (filter.provider !== undefined &&
      (typeof filter.provider !== 'string' || !filter.provider.trim())) {
    throw new TypeError('Filter provider harus berupa string non-kosong.');
  }
  if (filter.capability !== undefined && !capabilitySet.has(filter.capability)) {
    throw new TypeError('Filter capability tidak dikenal.');
  }
  if (filter.minContextWindow !== undefined &&
      (!Number.isSafeInteger(filter.minContextWindow) || filter.minContextWindow < 0)) {
    throw new RangeError('minContextWindow harus berupa bilangan bulat aman non-negatif.');
  }
}

export class ModelRegistry {
  private readonly models = new Map<string, ModelInfo>();

  /** Register or replace metadata for a model id. Inputs are defensively copied. */
  register(model: ModelInfo): this {
    validateModel(model);
    this.models.set(model.id, cloneModel(model));
    return this;
  }

  get(id: string): ModelInfo | undefined {
    const model = this.models.get(id);
    return model ? cloneModel(model) : undefined;
  }

  require(id: string): ModelInfo {
    const model = this.get(id);
    if (!model) throw new Error(`Model "${id}" tidak terdaftar.`);
    return model;
  }

  list(filter: ModelFilter = {}): ModelInfo[] {
    validateFilter(filter);
    const result: ModelInfo[] = [];
    for (const model of this.models.values()) {
      if (filter.provider !== undefined && model.provider !== filter.provider) continue;
      if (filter.capability !== undefined && !model.capabilities.includes(filter.capability)) continue;
      if (filter.minContextWindow !== undefined && model.contextWindow < filter.minContextWindow) continue;
      result.push(cloneModel(model));
    }
    return result;
  }

  supports(id: string, capability: ModelCapability): boolean {
    if (!capabilitySet.has(capability)) throw new TypeError('Capability tidak dikenal.');
    return this.models.get(id)?.capabilities.includes(capability) ?? false;
  }

  /** Model termurah untuk kombinasi token tertentu; model tanpa harga dilewati. */
  cheapest(usage: TokenUsageLike, filter: ModelFilter = {}): ModelInfo | undefined {
    validateUsage(usage);
    let best: ModelInfo | undefined;
    let bestCost = Number.POSITIVE_INFINITY;
    for (const model of this.list(filter)) {
      const cost = estimateCost(model, usage);
      if (cost !== undefined && cost < bestCost) {
        bestCost = cost;
        best = model;
      }
    }
    return best ? cloneModel(best) : undefined;
  }
}

/** Perkiraan biaya dalam USD, atau undefined bila harga model tidak diketahui. */
export function estimateCost(model: ModelInfo, usage: TokenUsageLike): number | undefined {
  validateModel(model);
  validateUsage(usage);
  if (!model.pricing) return undefined;
  const input = (usage.inputTokens / 1_000_000) * model.pricing.inputPerMillion;
  const output = (usage.outputTokens / 1_000_000) * model.pricing.outputPerMillion;
  const total = input + output;
  if (!Number.isFinite(total)) throw new RangeError('Estimasi biaya melampaui rentang angka finite.');
  return total;
}

export function createModelRegistry(models: readonly ModelInfo[] = []): ModelRegistry {
  if (!Array.isArray(models)) throw new TypeError('Daftar model harus berupa array.');
  const registry = new ModelRegistry();
  for (const model of models) registry.register(model);
  return registry;
}
