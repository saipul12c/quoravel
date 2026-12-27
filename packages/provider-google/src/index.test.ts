import { describe, expect, it, vi } from 'vitest';
import { createGoogleGeminiProvider } from './index.js';
import { createProviderRegistry, type CompletionOptions, type StreamChunk } from '../../ai-core/src/index.js';

const request: CompletionOptions = {
  model: 'gemini-3.8-flash',
  messages: [
    { role: 'system', content: 'Jawab singkat.' },
    { role: 'user', content: 'Halo' },
  ],
};
type FetchMock = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;

function create(fetcher: FetchMock) {
  return createGoogleGeminiProvider({
    id: 'google', apiKey: 'test-secret',
    models: ['gemini-3.8-flash', 'gemini-4-hydrogen'],
    fetch: fetcher as typeof fetch,
  });
}

describe('Google Gemini provider', () => {
  it('maps messages and normalizes generateContent responses', async () => {
    const fetcher = vi.fn<FetchMock>(async () => new Response(JSON.stringify({
      candidates: [{
        content: { parts: [{ text: 'Halo ' }, { text: 'juga' }] },
        finishReason: 'STOP',
      }],
      usageMetadata: { promptTokenCount: 5, candidatesTokenCount: 3 },
    })));
    const adapter = create(fetcher);
    await expect(adapter.complete(request)).resolves.toEqual({
      model: 'gemini-3.8-flash', content: 'Halo juga',
      usage: { inputTokens: 5, outputTokens: 3 }, finishReason: 'stop',
    });
    const [url, init] = fetcher.mock.calls[0] ?? [];
    expect(url).toBe('https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash:generateContent');
    expect(new Headers(init?.headers).get('x-goog-api-key')).toBe('test-secret');
    expect(JSON.parse(String(init?.body))).toMatchObject({
      systemInstruction: { parts: [{ text: 'Jawab singkat.' }] },
      contents: [{ role: 'user', parts: [{ text: 'Halo' }] }],
    });
  });

  it('streams Gemini SSE chunks and forwards AbortSignal', async () => {
    const payload = [
      { candidates: [{ content: { parts: [{ text: 'Ge' }] }, finishReason: null }] },
      { candidates: [{ content: { parts: [{ text: 'mini' }] }, finishReason: 'STOP' }] },
    ].map((event) => `data: ${JSON.stringify(event)}\n\n`).join('');
    const fetcher = vi.fn<FetchMock>(async () => new Response(payload));
    const adapter = create(fetcher);
    const controller = new AbortController();
    const chunks: StreamChunk[] = [];
    for await (const chunk of adapter.stream!({ ...request, signal: controller.signal })) chunks.push(chunk);
    expect(chunks).toEqual([{ delta: 'Ge', done: false }, { delta: 'mini', done: true }]);
    expect(fetcher.mock.calls[0]?.[1]?.signal).toBe(controller.signal);
    expect(String(fetcher.mock.calls[0]?.[0])).toContain(':streamGenerateContent?alt=sse');
  });

  it('validates credentials, model declarations and unsupported tool messages', async () => {
    expect(() => createGoogleGeminiProvider({ id: 'google', apiKey: '', models: ['x'] })).toThrow('apiKey');
    expect(() => createGoogleGeminiProvider({ id: 'google', apiKey: 'x', models: [] })).toThrow('Daftar model');
    const adapter = create(vi.fn<FetchMock>(async () => new Response('{}')));
    await expect(adapter.complete({
      model: 'gemini-3.8-flash',
      messages: [{ role: 'tool', content: 'result', toolCallId: '1' }],
    })).rejects.toThrow('Pesan tool');
  });
  it('routes Gemini completions through the shared ai-core registry', async () => {
    const fetcher = vi.fn<FetchMock>(async () => new Response(JSON.stringify({
      candidates: [{ content: { parts: [{ text: 'registry ok' }] }, finishReason: 'STOP' }],
      usageMetadata: { promptTokenCount: 1, candidatesTokenCount: 2 },
    })));
    const adapter = create(fetcher);
    const registry = createProviderRegistry([adapter]);
    await expect(registry.complete(request)).resolves.toMatchObject({ content: 'registry ok' });
  });

});
