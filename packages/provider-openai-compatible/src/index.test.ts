import { describe, expect, it, vi } from 'vitest';
import { createOpenAICompatibleProvider } from './index.js';
import { createProviderRegistry, type CompletionOptions, type StreamChunk } from '../../ai-core/src/index.js';

const request: CompletionOptions = {
  model: 'deepseek-chat',
  messages: [{ role: 'user', content: 'Halo' }],
};

type FetchMock = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;

function create(fetcher: FetchMock) {
  return createOpenAICompatibleProvider({
    id: 'deepseek',
    baseURL: 'https://api.deepseek.com/v1/',
    apiKey: 'test-secret',
    models: ['deepseek-chat', 'deepseek-reasoner'],
    fetch: fetcher as typeof fetch,
  });
}

describe('OpenAI-compatible provider', () => {
  it('sends chat requests and normalizes content and token usage', async () => {
    const fetcher = vi.fn<FetchMock>(async () => new Response(JSON.stringify({
      model: 'deepseek-chat',
      choices: [{ message: { content: 'Halo juga' }, finish_reason: 'stop' }],
      usage: { prompt_tokens: 4, completion_tokens: 3 },
    })));
    const adapter = create(fetcher);
    await expect(adapter.complete(request)).resolves.toEqual({
      model: 'deepseek-chat', content: 'Halo juga',
      usage: { inputTokens: 4, outputTokens: 3 }, finishReason: 'stop',
    });
    const [url, init] = fetcher.mock.calls[0] ?? [];
    expect(url).toBe('https://api.deepseek.com/v1/chat/completions');
    expect(new Headers(init?.headers).get('authorization')).toBe('Bearer test-secret');
    expect(JSON.parse(String(init?.body))).toMatchObject({ model: 'deepseek-chat' });
  });

  it('forwards cancellation and maps completion options', async () => {
    const fetcher = vi.fn<FetchMock>(async () => new Response(JSON.stringify({
      choices: [{ message: { content: 'ringkas' }, finish_reason: 'length' }],
      usage: { input_tokens: 2, output_tokens: 5 },
    })));
    const controller = new AbortController();
    const adapter = create(fetcher);
    const result = await adapter.complete({
      ...request, maxTokens: 20, temperature: 0.2, signal: controller.signal,
    });
    expect(fetcher.mock.calls[0]?.[1]?.signal).toBe(controller.signal);
    expect(JSON.parse(String(fetcher.mock.calls[0]?.[1]?.body))).toMatchObject({ max_tokens: 20, temperature: 0.2 });
    expect(result).toMatchObject({ finishReason: 'length', usage: { inputTokens: 2, outputTokens: 5 } });
  });

  it('streams SSE deltas and stops at the terminal event', async () => {
    const events = [
      { choices: [{ delta: { content: 'Ha' }, finish_reason: null }] },
      { choices: [{ delta: { content: 'lo' }, finish_reason: null }] },
      { choices: [{ delta: {}, finish_reason: 'stop' }] },
    ];
    const payload = events.map((event) => `data: ${JSON.stringify(event)}\n\n`).join('') + 'data: [DONE]\n\n';
    const fetcher = vi.fn<FetchMock>(async () => new Response(payload, {
      headers: { 'content-type': 'text/event-stream' },
    }));
    const adapter = create(fetcher);
    const chunks: StreamChunk[] = [];
    for await (const chunk of adapter.stream!(request)) chunks.push(chunk);
    expect(chunks).toEqual([
      { delta: 'Ha', done: false }, { delta: 'lo', done: false }, { delta: '', done: true },
    ]);
    expect(JSON.parse(String(fetcher.mock.calls[0]?.[1]?.body))).toMatchObject({ stream: true });
  });

  it('rejects HTTP failures and malformed completion payloads', async () => {
    const failed = create(vi.fn<FetchMock>(async () => new Response('sensitive body', {
      status: 401, statusText: 'Unauthorized',
    })));
    await expect(failed.complete(request)).rejects.toThrow('HTTP 401 Unauthorized');
    const malformed = create(vi.fn<FetchMock>(async () => new Response('{}')));
    await expect(malformed.complete(request)).rejects.toThrow('choices[0].message.content');
  });

  it('validates provider identity, endpoint and model declarations', () => {
    expect(() => createOpenAICompatibleProvider({ id: ' ', baseURL: 'https://example.com/v1', models: ['x'] })).toThrow('ID provider');
    expect(() => createOpenAICompatibleProvider({ id: 'p', baseURL: '/v1', models: ['x'] })).toThrow('URL absolut');
    expect(() => createOpenAICompatibleProvider({ id: 'p', baseURL: 'https://example.com/v1', models: [] })).toThrow('daftar model');
    expect(() => createOpenAICompatibleProvider({ id: 'p', baseURL: 'https://example.com/v1', models: ['x', 'x'] })).toThrow('daftar model');
  });
  it('routes vendor model completions through the shared ai-core registry', async () => {
    const fetcher = vi.fn<FetchMock>(async () => new Response(JSON.stringify({
      model: request.model, choices: [{ message: { content: 'registry ok' }, finish_reason: 'stop' }],
      usage: { prompt_tokens: 1, completion_tokens: 2 },
    })));
    const adapter = create(fetcher);
    const registry = createProviderRegistry([adapter]);
    await expect(registry.complete(request)).resolves.toMatchObject({ content: 'registry ok' });
  });

});
