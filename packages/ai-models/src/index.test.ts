import { describe, expect, it } from 'vitest';
import { createModelRegistry, estimateCost, ModelRegistry, MODEL_CAPABILITIES } from './index.js';

const model = {
  id: 'model-a',
  provider: 'vendor',
  contextWindow: 1000,
  maxOutputTokens: 100,
  capabilities: ['chat', 'tools'] as const,
  pricing: { inputPerMillion: 2, outputPerMillion: 4 },
};

describe('ModelRegistry', () => {
  it('filters models by provider, capability and context size', () => {
    const registry = new ModelRegistry().register(model).register({
      ...model, id: 'model-b', provider: 'other', contextWindow: 200, maxOutputTokens: 100,
    });
    expect(registry.list({ provider: 'vendor', capability: 'tools', minContextWindow: 500 }).map((item) => item.id))
      .toEqual(['model-a']);
    expect(registry.supports('model-a', 'chat')).toBe(true);
    expect(registry.supports('unknown', 'chat')).toBe(false);
  });

  it('estimates costs and selects the cheapest known model', () => {
    const registry = new ModelRegistry().register(model).register({
      ...model, id: 'cheap', pricing: { inputPerMillion: 1, outputPerMillion: 1 },
    });
    expect(estimateCost(model, { inputTokens: 1_000_000, outputTokens: 500_000 })).toBe(4);
    expect(registry.cheapest({ inputTokens: 100, outputTokens: 100 })?.id).toBe('cheap');
    const { pricing: _pricing, ...modelWithoutPricing } = model;
    void _pricing;
    expect(estimateCost(modelWithoutPricing, { inputTokens: 1, outputTokens: 1 })).toBeUndefined();
  });

  it('validates model metadata and pricing', () => {
    const registry = new ModelRegistry();
    const invalidModels = [
      { ...model, id: '' },
      { ...model, id: ' padded ' },
      { ...model, provider: ' ' },
      { ...model, contextWindow: 0 },
      { ...model, contextWindow: Number.POSITIVE_INFINITY },
      { ...model, maxOutputTokens: 0 },
      { ...model, maxOutputTokens: 1001 },
      { ...model, capabilities: ['unknown'] },
      { ...model, capabilities: ['chat', 'chat'] },
      { ...model, pricing: { inputPerMillion: -1, outputPerMillion: 1 } },
      { ...model, pricing: { inputPerMillion: 1, outputPerMillion: Number.NaN } },
    ];
    for (const invalid of invalidModels) expect(() => registry.register(invalid as never)).toThrow();
    expect(MODEL_CAPABILITIES).toContain('reasoning');
  });

  it('defensively copies registered and returned metadata', () => {
    const capabilities: ('chat' | 'tools')[] = ['chat', 'tools'];
    const pricing = { inputPerMillion: 2, outputPerMillion: 4 };
    const input = { ...model, capabilities, pricing };
    const registry = new ModelRegistry().register(input);
    capabilities.pop();
    pricing.inputPerMillion = 999;
    const returned = registry.require('model-a');
    (returned.capabilities as unknown as string[]).pop();
    if (returned.pricing) returned.pricing.inputPerMillion = 999;
    expect(registry.require('model-a')).toEqual(model);
    expect(registry.list()[0]).toEqual(model);
  });

  it('validates token usage and filters', () => {
    expect(() => estimateCost(model, { inputTokens: -1, outputTokens: 0 })).toThrow();
    expect(() => estimateCost(model, { inputTokens: 1.5, outputTokens: 0 })).toThrow();
    expect(() => estimateCost(model, { inputTokens: Number.MAX_SAFE_INTEGER + 1, outputTokens: 0 })).toThrow();
    const registry = createModelRegistry([model]);
    expect(() => registry.list({ minContextWindow: -1 })).toThrow();
    expect(() => registry.list({ capability: 'unknown' as never })).toThrow();
    expect(() => registry.cheapest({ inputTokens: 0, outputTokens: Number.NaN })).toThrow();
  });

  it('replaces a model with the same id and skips unknown pricing', () => {
    const registry = new ModelRegistry().register(model).register({ ...model, provider: 'replacement' });
    expect(registry.require('model-a').provider).toBe('replacement');
    expect(registry.cheapest({ inputTokens: 1, outputTokens: 1 }, { provider: 'missing' })).toBeUndefined();
  });
});
