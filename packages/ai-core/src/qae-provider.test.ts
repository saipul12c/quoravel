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
      timeoutMs: 5_000,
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

  it('aborts inference when the configured timeout expires', async () => {
    const fetch = vi.fn((_input: RequestInfo | URL, init?: RequestInit) => new Promise<Response>((_resolve, reject) => {
      init?.signal?.addEventListener('abort', () => reject(new Error('aborted')), { once: true });
    }));
    const provider = new QAEProvider({
      models: ['local-model'],
      fetch,
      timeoutMs: 1,
    });
    await expect(provider.complete({ model: 'local-model', messages: [] }))
      .rejects.toThrow('melewati batas waktu 1 ms');
  });

  it('rejects invalid timeout configuration', () => {
    expect(() => new QAEProvider({ models: ['local-model'], timeoutMs: 0 }))
      .toThrow('timeoutMs');
  });

  it('rejects malformed runtime configuration before issuing requests', () => {
    const fetch = vi.fn();
    for (const models of [null, [], ['  '], [' local-model '], [1], Array(1)]) {
      expect(() => new QAEProvider({ models: models as unknown as string[], fetch }))
        .toThrow('daftar model');
    }
    for (const baseUrl of ['', 'not-a-url', 'file:///tmp/qae', 'https://user:pass@example.com',
      'https://example.com?token=secret', 'https://example.com#fragment']) {
      expect(() => new QAEProvider({ models: ['local-model'], baseUrl }))
        .toThrow('baseUrl');
    }
    expect(() => new QAEProvider({
      models: ['local-model'], apiKey: '   ',
    })).toThrow('apiKey');
    expect(() => new QAEProvider({
      models: ['local-model'], fetch: null as unknown as typeof fetch,
    })).toThrow('fetch');
    expect(fetch).not.toHaveBeenCalled();
  });

  it('preserves a configured base path while normalizing trailing slashes', async () => {
    const fetch = vi.fn(async () => new Response(JSON.stringify({
      choices: [{ message: { content: 'ok' } }],
    }), { status: 200 }));
    const provider = new QAEProvider({
      models: ['local-model'],
      baseUrl: 'https://localhost:8765/qae///',
      fetch,
    });
    await provider.complete({ model: 'local-model', messages: [] });
    expect(fetch).toHaveBeenCalledWith(
      'https://localhost:8765/qae/v1/chat/completions',
      expect.objectContaining({ method: 'POST' }),
    );
  });
});
