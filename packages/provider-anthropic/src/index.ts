/**
 * @quoravel/provider-anthropic
 * Native Fetch adapter for the Anthropic Messages API.
 */
import type { AIProvider, CompletionOptions, CompletionResult, ProviderCapabilities, StreamChunk } from '@quoravel/ai-core';

export interface AnthropicProviderOptions {
  readonly id: string;
  readonly apiKey: string;
  readonly models: readonly string[];
  readonly baseURL?: string;
  readonly apiVersion?: string;
  readonly defaultMaxTokens?: number;
  readonly fetch?: typeof fetch;
}

function record(value: unknown): Record<string, unknown> | undefined {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown> : undefined;
}

function tokenCount(value: unknown): number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : 0;
}

function validate(options: AnthropicProviderOptions): void {
  if (!options || typeof options !== 'object') throw new TypeError('Opsi Anthropic wajib berupa object.');
  if (typeof options.id !== 'string' || !options.id.trim() || options.id !== options.id.trim()) {
    throw new TypeError('ID provider Anthropic tidak valid.');
  }
  if (typeof options.apiKey !== 'string' || !options.apiKey.trim()) throw new TypeError('apiKey Anthropic wajib diisi.');
  if (!Array.isArray(options.models) || options.models.length === 0 ||
      options.models.some((model) => typeof model !== 'string' || !model.trim()) ||
      new Set(options.models).size !== options.models.length) {
    throw new TypeError('Daftar model Anthropic harus unik dan tidak kosong.');
  }
  const baseURL = options.baseURL ?? 'https://api.anthropic.com';
  let url: URL;
  try { url = new URL(baseURL); } catch { throw new TypeError('baseURL Anthropic harus berupa URL absolut.'); }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') throw new TypeError('baseURL Anthropic hanya mendukung HTTP(S).');
  if (options.defaultMaxTokens !== undefined &&
      (!Number.isSafeInteger(options.defaultMaxTokens) || options.defaultMaxTokens < 1)) {
    throw new RangeError('defaultMaxTokens harus berupa bilangan bulat positif.');
  }
  if (options.fetch !== undefined && typeof options.fetch !== 'function') throw new TypeError('fetch harus berupa function.');
}

function mapMessages(completion: CompletionOptions): { system?: string; messages: { role: 'user' | 'assistant'; content: string }[] } {
  const system = completion.messages.filter((message) => message.role === 'system').map((message) => message.content).join('\n');
  const messages = completion.messages.filter((message) => message.role !== 'system').map((message) => {
    if (message.role === 'tool') throw new TypeError('Pesan tool belum didukung oleh kontrak AI core untuk adapter Anthropic.');
    return { role: message.role as 'user' | 'assistant', content: message.content };
  });
  if (messages.length === 0) throw new TypeError('Anthropic membutuhkan minimal satu pesan user/assistant.');
  return { ...(system ? { system } : {}), messages };
}

function finishReason(value: unknown): CompletionResult['finishReason'] {
  if (value === 'max_tokens') return 'length';
  if (value === 'tool_use') return 'tool-calls';
  return 'stop';
}

function parseResponse(payload: unknown, requestedModel: string): CompletionResult {
  const root = record(payload);
  if (!root || !Array.isArray(root.content)) throw new TypeError('Respons Anthropic tidak memiliki content blocks yang valid.');
  const content = root.content.map((item) => {
    const block = record(item);
    return block?.type === 'text' && typeof block.text === 'string' ? block.text : '';
  }).join('');
  const usage = record(root.usage);
  return {
    model: typeof root.model === 'string' && root.model ? root.model : requestedModel,
    content,
    usage: { inputTokens: tokenCount(usage?.input_tokens), outputTokens: tokenCount(usage?.output_tokens) },
    finishReason: finishReason(root.stop_reason),
  };
}

function parseEvent(data: string): { chunk?: StreamChunk; terminal: boolean } | undefined {
  if (!data) return undefined;
  let payload: unknown;
  try { payload = JSON.parse(data); } catch { throw new TypeError('Event SSE Anthropic bukan JSON yang valid.'); }
  const root = record(payload);
  if (!root) return undefined;
  if (root.type === 'error') throw new Error('Anthropic mengirim error pada stream.');
  if (root.type === 'message_stop') return { chunk: { delta: '', done: true }, terminal: true };
  if (root.type !== 'content_block_delta') return undefined;
  const delta = record(root.delta);
  if (delta?.type !== 'text_delta' || typeof delta.text !== 'string') return undefined;
  return { chunk: { delta: delta.text, done: false }, terminal: false };
}

export function createAnthropicProvider(options: AnthropicProviderOptions): AIProvider {
  validate(options);
  const baseURL = (options.baseURL ?? 'https://api.anthropic.com').replace(/\/+$/, '');
  const url = baseURL.endsWith('/v1/messages') ? baseURL : baseURL + '/v1/messages';
  const transport = options.fetch ?? globalThis.fetch;
  const models = Object.freeze([...options.models]);
  const capabilities: ProviderCapabilities = Object.freeze({ streaming: true, tools: false, embeddings: false });
  const apiVersion = options.apiVersion ?? '2026-10-21';
  const defaultMaxTokens = options.defaultMaxTokens ?? 1024;

  function headers(): Headers {
    return new Headers({
      'content-type': 'application/json',
      'x-api-key': options.apiKey,
      'anthropic-version': apiVersion,
    });
  }

  function requestBody(completion: CompletionOptions, streaming: boolean): string {
    const mapped = mapMessages(completion);
    return JSON.stringify({
      model: completion.model,
      max_tokens: completion.maxTokens ?? defaultMaxTokens,
      messages: mapped.messages,
      ...(mapped.system ? { system: mapped.system } : {}),
      ...(streaming ? { stream: true } : {}),
      ...(completion.temperature === undefined ? {} : { temperature: completion.temperature }),
      ...(completion.stop === undefined ? {} : { stop_sequences: completion.stop }),
    });
  }

  async function send(completion: CompletionOptions, streaming: boolean): Promise<Response> {
    const response = await transport(url, {
      method: 'POST',
      headers: headers(),
      ...(completion.signal === undefined ? {} : { signal: completion.signal }),
      body: requestBody(completion, streaming),
    });
    if (!response.ok) throw new Error(`Anthropic API mengembalikan HTTP ${response.status} ${response.statusText}.`.trim());
    return response;
  }

  async function complete(completion: CompletionOptions): Promise<CompletionResult> {
    const response = await send(completion, false);
    let payload: unknown;
    try { payload = await response.json(); } catch { throw new TypeError('Respons Anthropic bukan JSON yang valid.'); }
    return parseResponse(payload, completion.model);
  }

  async function* stream(completion: CompletionOptions): AsyncIterable<StreamChunk> {
    const response = await send(completion, true);
    if (!response.body) throw new TypeError('Anthropic tidak menyediakan response body untuk streaming.');
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    try {
      while (true) {
        const result = await reader.read();
        buffer += decoder.decode(result.value, { stream: !result.done });
        let newline = buffer.indexOf('\n');
        while (newline !== -1) {
          const line = buffer.slice(0, newline).replace(/\r$/, '');
          buffer = buffer.slice(newline + 1);
          if (line.startsWith('data:')) {
            const parsed = parseEvent(line.slice(5).trim());
            if (parsed?.chunk) {
              yield parsed.chunk;
              if (parsed.terminal) return;
            }
          }
          newline = buffer.indexOf('\n');
        }
        if (result.done) break;
      }
      if (buffer.trim().startsWith('data:')) {
        const parsed = parseEvent(buffer.trim().slice(5).trim());
        if (parsed?.chunk) {
          yield parsed.chunk;
          if (parsed.terminal) return;
        }
      }
      yield { delta: '', done: true };
    } finally {
      reader.releaseLock();
    }
  }

  return Object.freeze({ id: options.id, models, capabilities, complete, stream });
}
