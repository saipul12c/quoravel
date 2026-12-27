import { describe, expect, it } from 'vitest';
import { ModelRegistry, estimateCost } from './index.js';
const model = { id: 'model-a', provider: 'vendor', contextWindow: 1000, maxOutputTokens: 100, capabilities: ['chat', 'tools'] as const,
  pricing: { inputPerMillion: 2, outputPerMillion: 4 } };
describe('ModelRegistry', () => {
  it('filters models by provider, capability and context size', () => {
    const registry = new ModelRegistry().register(model).register({ ...model, id: 'model-b', provider: 'other', contextWindow: 200 });
    expect(registry.list({ provider: 'vendor', capability: 'tools', minContextWindow: 500 }).map((item) => item.id)).toEqual(['model-a']);
    expect(registry.supports('model-a', 'chat')).toBe(true);
    expect(registry.supports('unknown', 'chat')).toBe(false);
  });
  it('estimates costs and selects the cheapest known model', () => {
    const registry = new ModelRegistry().register(model).register({ ...model, id: 'cheap', pricing: { inputPerMillion: 1, outputPerMillion: 1 } });
    expect(estimateCost(model, { inputTokens: 1_000_000, outputTokens: 500_000 })).toBe(4);
    expect(registry.cheapest({ inputTokens: 100, outputTokens: 100 })?.id).toBe('cheap');
    expect(() => registry.register({ ...model, id: '', contextWindow: 1 })).toThrow();
    expect(() => registry.register({ ...model, id: 'bad', contextWindow: 0 })).toThrow();
  });
});