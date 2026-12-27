import { describe, expect, it, vi } from 'vitest';
import { createAnthropicProvider } from './index.js';
import { createProviderRegistry, type CompletionOptions, type StreamChunk } from '../../ai-core/src/index.js';

const request: CompletionOptions = {
  model: 'claude-opus-5-6',
  messages: [
    { role: 'system', content: 'Jawab ringkas.' },
    { role: 'user', content: 'Halo' },
  ],
};
type FetchMock = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;

function create(fetcher: FetchMock) {
  return createAnthropicProvider({
    id: 'anthropic', apiKey: 'test-secret',
    models: ['claude-opus-5-6', 'claude-sonnet-5-6', 'claude-haiku-5-5'],
    fetch: fetcher as typeof fetch,
  });
}

describe('Anthropic provider', () => {
  it('maps system messages and normalizes the Messages API response', async () => {
    const fetcher = vi.fn<FetchMock>(async () => new Response(JSON.stringify({
      model: 'claude-opus-5-6',
      content: [{ type: 'text', text: 'Halo juga' }],
      stop_reason: 'end_turn',
      usage: { input_tokens: 8, output_tokens: 4 },
    })));
    const adapter = create(fetcher);
    await expect(adapter.complete(request)).resolves.toEqual({
      model: 'claude-opus-5-6', content: 'Halo juga',
      usage: { inputTokens: 8, outputTokens: 4 }, finishReason: 'stop',
    });
    const init = fetcher.mock.calls[0]?.[1];
    expect(new Headers(init?.headers).get('x-api-key')).toBe('test-secret');
    expect(new Headers(init?.headers).get('anthropic-version')).toBe('2026-10-21');
    expect(JSON.parse(String(init?.body))).toMatchObject({
      system: 'Jawab ringkas.',
      messages: [{ role: 'user', content: 'Halo' }],
      max_tokens: 1024,
    });
  });

  it('streams text deltas from content_block_delta events', async () => {
    const events = [
      { type: 'content_block_delta', delta: { type: 'text_delta', text: 'Ha' } },
      { type: 'content_block_delta', delta: { type: 'text_delta', text: 'lo' } },
      { type: 'message_stop' },
    ];
    const payload = events.map((event) => `event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`).join('');
    const fetcher = vi.fn<FetchMock>(async () => new Response(payload));
    const adapter = create(fetcher);
    const chunks: StreamChunk[] = [];
    for await (const chunk of adapter.stream!(request)) chunks.push(chunk);
    expect(chunks).toEqual([
      { delta: 'Ha', done: false }, { delta: 'lo', done: false }, { delta: '', done: true },
    ]);
  });

  it('forwards cancellation and rejects invalid credentials or tool messages', async () => {
    const fetcher = vi.fn<FetchMock>(async () => new Response(JSON.stringify({
      content: [], usage: {}, stop_reason: 'max_tokens',
    })));
    const adapter = create(fetcher);
    const controller = new AbortController();
    await adapter.complete({ ...request, signal: controller.signal });
    expect(fetcher.mock.calls[0]?.[1]?.signal).toBe(controller.signal);
    expect(() => createAnthropicProvider({ id: 'anthropic', apiKey: '', models: ['x'] })).toThrow('apiKey');
    await expect(adapter.complete({
      model: 'claude-opus-5-6',
      messages: [{ role: 'tool', content: 'hasil', toolCallId: '1' }],
    })).rejects.toThrow('Pesan tool');
  });

  it('validates endpoint and model declarations', () => {
    expect(() => createAnthropicProvider({ id: 'anthropic', apiKey: 'x', models: [] })).toThrow('Daftar model');
    expect(() => createAnthropicProvider({ id: 'anthropic', apiKey: 'x', models: ['x'], baseURL: '/bad' })).toThrow('URL absolut');
  });
  it('routes Claude completions through the shared ai-core registry', async () => {
    const fetcher = vi.fn<FetchMock>(async () => new Response(JSON.stringify({
      model: request.model, content: [{ type: 'text', text: 'registry ok' }],
      stop_reason: 'end_turn', usage: { input_tokens: 1, output_tokens: 2 },
    })));
    const adapter = create(fetcher);
    const registry = createProviderRegistry([adapter]);
    await expect(registry.complete(request)).resolves.toMatchObject({ content: 'registry ok' });
  });

});
