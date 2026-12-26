/**
 * @quoravel/provider-ollama
 * Native Fetch adapter for Ollama's local /api/chat NDJSON endpoint.
 */
import type { AIProvider, CompletionOptions, CompletionResult, ProviderCapabilities, StreamChunk } from '@quoravel/ai-core';

export interface OllamaProviderOptions {
  readonly id: string;
  readonly models: readonly string[];
  readonly baseURL?: string;
  readonly headers?: Readonly<Record<string, string>>;
  readonly fetch?: typeof fetch;
}

function record(value: unknown): Record<string, unknown> | undefined {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown> : undefined;
}

function count(value: unknown): number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : 0;
}

function validate(options: OllamaProviderOptions): void {
  if (!options || typeof options !== 'object') throw new TypeError('Opsi Ollama wajib berupa object.');
  if (typeof options.id !== 'string' || !options.id.trim() || options.id !== options.id.trim()) {
    throw new TypeError('ID provider Ollama tidak valid.');
  }
  if (!Array.isArray(options.models) || options.models.length === 0 ||
      options.models.some((model) => typeof model !== 'string' || !model.trim()) ||
      new Set(options.models).size !== options.models.length) {
    throw new TypeError('Daftar model Ollama harus unik dan tidak kosong.');
  }
  const baseURL = options.baseURL ?? 'http://127.0.0.1:11434';
  let url: URL;
  try { url = new URL(baseURL); } catch { throw new TypeError('baseURL Ollama harus berupa URL absolut.'); }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') throw new TypeError('baseURL Ollama hanya mendukung HTTP(S).');
  if (options.headers !== undefined && (!options.headers || typeof options.headers !== 'object' || Array.isArray(options.headers))) {
    throw new TypeError('headers Ollama harus berupa object.');
  }
  if (options.fetch !== undefined && typeof options.fetch !== 'function') throw new TypeError('fetch harus berupa function.');
}

function finishReason(value: unknown): CompletionResult['finishReason'] {
  return value === 'length' || value === 'max_tokens' ? 'length' : 'stop';
}

function parseCompletion(payload: unknown, requestedModel: string): CompletionResult {
  const root = record(payload);
  const message = record(root?.message);
  if (!root || !message || typeof message.content !== 'string') {
    throw new TypeError('Respons Ollama tidak memiliki message.content yang valid.');
  }
  return {
    model: typeof root.model === 'string' && root.model ? root.model : requestedModel,
    content: message.content,
    usage: {
      inputTokens: count(root.prompt_eval_count),
      outputTokens: count(root.eval_count),
    },
    finishReason: finishReason(root.done_reason),
  };
}

export function createOllamaProvider(options: OllamaProviderOptions): AIProvider {
  validate(options);
  const baseURL = (options.baseURL ?? 'http://127.0.0.1:11434').replace(/\/+$/, '');
  const url = baseURL.endsWith('/api/chat') ? baseURL : baseURL + '/api/chat';
  const transport = options.fetch ?? globalThis.fetch;
  const models = Object.freeze([...options.models]);
  const capabilities: ProviderCapabilities = Object.freeze({ streaming: true, tools: false, embeddings: false });

  function requestHeaders(): Headers {
    const headers = new Headers(options.headers as Record<string, string> | undefined);
    headers.set('content-type', 'application/json');
    return headers;
  }

  function requestBody(completion: CompletionOptions, streaming: boolean): string {
    return JSON.stringify({
      model: completion.model,
      messages: completion.messages,
      stream: streaming,
      ...(completion.temperature === undefined && completion.maxTokens === undefined && completion.stop === undefined
        ? {} : {
          options: {
            ...(completion.temperature === undefined ? {} : { temperature: completion.temperature }),
            ...(completion.maxTokens === undefined ? {} : { num_predict: completion.maxTokens }),
            ...(completion.stop === undefined ? {} : { stop: completion.stop }),
          },
        }),
    });
  }

  async function send(completion: CompletionOptions, streaming: boolean): Promise<Response> {
    const response = await transport(url, {
      method: 'POST',
      headers: requestHeaders(),
      ...(completion.signal === undefined ? {} : { signal: completion.signal }),
      body: requestBody(completion, streaming),
    });
    if (!response.ok) throw new Error(`Ollama API mengembalikan HTTP ${response.status} ${response.statusText}.`.trim());
    return response;
  }

  async function complete(completion: CompletionOptions): Promise<CompletionResult> {
    const response = await send(completion, false);
    let payload: unknown;
    try { payload = await response.json(); } catch { throw new TypeError('Respons Ollama bukan JSON yang valid.'); }
    return parseCompletion(payload, completion.model);
  }

  async function* stream(completion: CompletionOptions): AsyncIterable<StreamChunk> {
    const response = await send(completion, true);
    if (!response.body) throw new TypeError('Ollama tidak menyediakan response body untuk streaming.');
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    try {
      while (true) {
        const result = await reader.read();
        buffer += decoder.decode(result.value, { stream: !result.done });
        let newline = buffer.indexOf('\n');
        while (newline !== -1) {
          const line = buffer.slice(0, newline).trim();
          buffer = buffer.slice(newline + 1);
          if (line) {
            let payload: unknown;
            try { payload = JSON.parse(line); } catch { throw new TypeError('Chunk NDJSON Ollama tidak valid.'); }
            const root = record(payload);
            const message = record(root?.message);
            const delta = typeof message?.content === 'string' ? message.content : '';
            const done = root?.done === true;
            if (delta || done) yield { delta, done };
            if (done) return;
          }
          newline = buffer.indexOf('\n');
        }
        if (result.done) break;
      }
      if (buffer.trim()) {
        let payload: unknown;
        try { payload = JSON.parse(buffer.trim()); } catch { throw new TypeError('Chunk NDJSON Ollama tidak valid.'); }
        const root = record(payload);
        const message = record(root?.message);
        const delta = typeof message?.content === 'string' ? message.content : '';
        const done = root?.done === true;
        if (delta || done) yield { delta, done };
        if (done) return;
      }
      yield { delta: '', done: true };
    } finally {
      reader.releaseLock();
    }
  }

  return Object.freeze({ id: options.id, models, capabilities, complete, stream });
}
