import { describe, expect, it, vi } from 'vitest';
import { AIError, ProviderRegistry, createProviderRegistry, type AIProvider, type CompletionOptions, type CompletionResult } from './index.js';

function provider(id: string, models: string[]): AIProvider {
  return {
    id,
    models,
    capabilities: { streaming: false, tools: false, embeddings: false },
    complete: vi.fn(async (options: CompletionOptions): Promise<CompletionResult> => ({
      model: options.model,
      content: id,
      usage: { inputTokens: 1, outputTokens: 1 },
      finishReason: 'stop',
    })),
  };
}

describe('ProviderRegistry', () => {
  it('resolves the first provider for a model and completes requests', async () => {
    const first = provider('first', ['model-a']);
    const second = provider('second', ['model-a']);
    const registry = createProviderRegistry([first, second]);
    expect(registry.resolve('model-a')).toBe(first);
    await expect(registry.complete({ model: 'model-a', messages: [] })).resolves.toMatchObject({ content: 'first' });
    expect(registry.list()).toHaveLength(2);
  });

  it('validates ids, reports missing providers and handles unregister', async () => {
    const registry = new ProviderRegistry();
    expect(() => registry.register(provider(' ', ['x']))).toThrow(AIError);
    await expect(registry.complete({ model: 'missing', messages: [] })).rejects.toMatchObject({ code: 'no-provider' });
    registry.register(provider('p', ['x']));
    expect(registry.unregister('p')).toBe(true);
    expect(registry.unregister('p')).toBe(false);
  });
});
