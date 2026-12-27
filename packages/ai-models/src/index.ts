/**
 * @quoravel/ai-models
 *
 * Registry of model metadata: context limits, pricing and capabilities.
 * Providers live in `@quoravel/ai-core`; this package only describes models
 * so routing and cost estimation stay provider-agnostic.
 */

export type ModelCapability = 'chat' | 'completion' | 'tools' | 'vision' | 'embedding' | 'reasoning';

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

export class ModelRegistry {
  private readonly models = new Map<string, ModelInfo>();

  register(model: ModelInfo): this {
    if (!model.id.trim()) throw new Error('Id model tidak boleh kosong.');
    if (model.contextWindow <= 0) throw new Error(`contextWindow untuk "${model.id}" harus > 0.`);
    this.models.set(model.id, model);
    return this;
  }

  get(id: string): ModelInfo | undefined {
    return this.models.get(id);
  }

  require(id: string): ModelInfo {
    const model = this.models.get(id);
    if (!model) throw new Error(`Model "${id}" tidak terdaftar.`);
    return model;
  }

  list(filter: ModelFilter = {}): ModelInfo[] {
    const result: ModelInfo[] = [];
    for (const model of this.models.values()) {
      if (filter.provider !== undefined && model.provider !== filter.provider) continue;
      if (filter.capability !== undefined && !model.capabilities.includes(filter.capability)) continue;
      if (filter.minContextWindow !== undefined && model.contextWindow < filter.minContextWindow) continue;
      result.push(model);
    }
    return result;
  }

  supports(id: string, capability: ModelCapability): boolean {
    return this.models.get(id)?.capabilities.includes(capability) ?? false;
  }

  /** Model termurah untuk kombinasi token tertentu. */
  cheapest(usage: TokenUsageLike, filter: ModelFilter = {}): ModelInfo | undefined {
    let best: ModelInfo | undefined;
    let bestCost = Number.POSITIVE_INFINITY;
    for (const model of this.list(filter)) {
      const cost = estimateCost(model, usage);
      if (cost !== undefined && cost < bestCost) {
        bestCost = cost;
        best = model;
      }
    }
    return best;
  }
}

/** Perkiraan biaya dalam USD, atau `undefined` bila harga model tidak diketahui. */
export function estimateCost(model: ModelInfo, usage: TokenUsageLike): number | undefined {
  if (!model.pricing) return undefined;
  const input = (usage.inputTokens / 1_000_000) * model.pricing.inputPerMillion;
  const output = (usage.outputTokens / 1_000_000) * model.pricing.outputPerMillion;
  return input + output;
}

export function createModelRegistry(models: readonly ModelInfo[] = []): ModelRegistry {
  const registry = new ModelRegistry();
  for (const model of models) registry.register(model);
  return registry;
}
