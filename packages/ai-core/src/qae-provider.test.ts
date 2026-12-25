import { describe, expect, it, vi } from 'vitest';
import { QAEProvider } from './qae-provider.js';

describe('QAEProvider', () => {
  it('sends typed chat messages to the local QAE service', async () => {
    const fetch = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      expect(new Headers(init?.headers).get('authorization')).toBe('Bearer local-secret');
      const body = JSON.parse(String(init?.body));
      expect(body.messages).toEqual([{ role: 'user', content: 'Halo' }]);
      return new Response(JSON.stringify({
        model: 'qwen2.5:7b',
        choices: [{ message: { content: 'Hai' }, finish_reason: 'stop' }],
        usage: { prompt_tokens: 4, completion_tokens: 2 },
      }), { status: 200, headers: { 'content-type': 'application/json' } });
    });
    const provider = new QAEProvider({
      models: ['qwen2.5:7b'],
      apiKey: 'local-secret',
      fetch,
    });
    await expect(provider.complete({
      model: 'qwen2.5:7b',
      messages: [{ role: 'user', content: 'Halo' }],
    })).resolves.toMatchObject({
      content: 'Hai',
      usage: { inputTokens: 4, outputTokens: 2 },
      finishReason: 'stop',
    });
  });

  it('rejects models outside its allowlist before making a request', async () => {
    const fetch = vi.fn();
    const provider = new QAEProvider({ models: ['local-model'], fetch });
    await expect(provider.complete({ model: 'other-model', messages: [] })).rejects.toThrow('tidak dikonfigurasi');
    expect(fetch).not.toHaveBeenCalled();
  });

  it('reports HTTP and malformed payload failures', async () => {
    const provider = new QAEProvider({
      models: ['local-model'],
      fetch: vi.fn(async () => new Response(JSON.stringify({ error: { message: 'offline' } }), { status: 502 })),
    });
    await expect(provider.complete({ model: 'local-model', messages: [] })).rejects.toThrow('offline');
  });
});
