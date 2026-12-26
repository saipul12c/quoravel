import { describe, expect, it, vi } from 'vitest';
import { createOllamaProvider } from './index.js';
import { createProviderRegistry, type CompletionOptions, type StreamChunk } from '../../ai-core/src/index.js';

const request: CompletionOptions = {
  model: 'llama3.3',
  messages: [{ role: 'user', content: 'Halo' }],
};
type FetchMock = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;

function create(fetcher: FetchMock) {
  return createOllamaProvider({
    id: 'ollama',
    models: ['llama3.3', 'qwen3', 'deepseek-r1'],
    fetch: fetcher as typeof fetch,
  });
}

describe('Ollama provider', () => {
  it('sends a non-streaming /api/chat request and normalizes usage', async () => {
    const fetcher = vi.fn<FetchMock>(async () => new Response(JSON.stringify({
      model: 'llama3.3',
      message: { role: 'assistant', content: 'Halo juga' },
      done: true, done_reason: 'stop',
      prompt_eval_count: 7, eval_count: 4,
    })));
    const adapter = create(fetcher);
    await expect(adapter.complete(request)).resolves.toEqual({
      model: 'llama3.3', content: 'Halo juga',
      usage: { inputTokens: 7, outputTokens: 4 }, finishReason: 'stop',
    });
    expect(fetcher.mock.calls[0]?.[0]).toBe('http://127.0.0.1:11434/api/chat');
    expect(JSON.parse(String(fetcher.mock.calls[0]?.[1]?.body))).toMatchObject({ model: 'llama3.3', stream: false });
  });

  it('streams newline-delimited JSON and forwards cancellation', async () => {
    const payload = [
      { message: { content: 'Ha' }, done: false },
      { message: { content: 'lo' }, done: false },
      { message: { content: '' }, done: true },
    ].map((event) => JSON.stringify(event)).join('\n') + '\n';
    const fetcher = vi.fn<FetchMock>(async () => new Response(payload));
    const adapter = create(fetcher);
    const controller = new AbortController();
    const chunks: StreamChunk[] = [];
    for await (const chunk of adapter.stream!({ ...request, signal: controller.signal })) chunks.push(chunk);
    expect(chunks).toEqual([
      { delta: 'Ha', done: false }, { delta: 'lo', done: false }, { delta: '', done: true },
    ]);
    expect(fetcher.mock.calls[0]?.[1]?.signal).toBe(controller.signal);
  });

  it('maps generation options and validates model declarations', async () => {
    const fetcher = vi.fn<FetchMock>(async () => new Response(JSON.stringify({
      message: { content: 'OK' }, done: true,
    })));
    const adapter = create(fetcher);
    await adapter.complete({ ...request, temperature: 0.3, maxTokens: 80, stop: ['END'] });
    expect(JSON.parse(String(fetcher.mock.calls[0]?.[1]?.body))).toMatchObject({
      options: { temperature: 0.3, num_predict: 80, stop: ['END'] },
    });
    expect(() => createOllamaProvider({ id: 'ollama', models: [] })).toThrow('Daftar model');
    expect(() => createOllamaProvider({ id: 'ollama', models: ['x'], baseURL: '/bad' })).toThrow('URL absolut');
  });
  it('routes local model completions through the shared ai-core registry', async () => {
    const fetcher = vi.fn<FetchMock>(async () => new Response(JSON.stringify({
      model: request.model, message: { role: 'assistant', content: 'registry ok' },
      done: true, prompt_eval_count: 1, eval_count: 2,
    })));
    const adapter = create(fetcher);
    const registry = createProviderRegistry([adapter]);
    await expect(registry.complete(request)).resolves.toMatchObject({ content: 'registry ok' });
  });

});
