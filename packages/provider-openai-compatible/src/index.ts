/**
 * @quoravel/provider-openai-compatible
 * Fetch-based adapter for OpenAI Chat Completions and SSE-compatible APIs.
 */
import type { AIProvider, CompletionOptions, CompletionResult, ProviderCapabilities, StreamChunk } from '@quoravel/ai-core';

export interface OpenAICompatibleProviderOptions {
  readonly id: string;
  /** Absolute API root, e.g. https://api.openai.com/v1 or a local /v1 endpoint. */
  readonly baseURL: string;
  readonly apiKey?: string;
  readonly models: readonly string[];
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

function finishReason(value: unknown): CompletionResult['finishReason'] {
  if (value === 'length') return 'length';
  if (value === 'tool_calls' || value === 'function_call') return 'tool-calls';
  return 'stop';
}

function parseCompletion(payload: unknown, requestedModel: string): CompletionResult {
  const root = record(payload);
  const choices = root?.choices;
  const choice = Array.isArray(choices) ? record(choices[0]) : undefined;
  const message = record(choice?.message);
  if (!root || !choice || !message || typeof message.content !== 'string') {
    throw new TypeError('Respons API kompatibel OpenAI tidak memiliki choices[0].message.content yang valid.');
  }
  const usage = record(root.usage);
  return {
    model: typeof root.model === 'string' && root.model ? root.model : requestedModel,
    content: message.content,
    usage: {
      inputTokens: count(usage?.prompt_tokens ?? usage?.input_tokens),
      outputTokens: count(usage?.completion_tokens ?? usage?.output_tokens),
    },
    finishReason: finishReason(choice.finish_reason),
  };
}

function parseSSELine(line: string): { chunk: StreamChunk; terminal: boolean } | undefined {
  if (!line.startsWith('data:')) return undefined;
  const data = line.slice(5).trim();
  if (!data) return undefined;
  if (data === '[DONE]') return { chunk: { delta: '', done: true }, terminal: true };
  let payload: unknown;
  try { payload = JSON.parse(data); }
  catch { throw new TypeError('Endpoint streaming mengirim event SSE JSON yang tidak valid.'); }
  const root = record(payload);
  const choices = root?.choices;
  const choice = Array.isArray(choices) ? record(choices[0]) : undefined;
  if (!choice) return undefined;
  const delta = record(choice.delta);
  const content = typeof delta?.content === 'string' ? delta.content : '';
  const terminal = choice.finish_reason !== null && choice.finish_reason !== undefined;
  return content || terminal ? { chunk: { delta: content, done: terminal }, terminal } : undefined;
}

function validate(options: OpenAICompatibleProviderOptions): void {
  if (!options || typeof options !== 'object') throw new TypeError('Opsi provider wajib berupa object.');
  if (typeof options.id !== 'string' || !options.id.trim() || options.id !== options.id.trim()) {
    throw new TypeError('ID provider harus berupa string non-kosong tanpa spasi tepi.');
  }
  if (typeof options.baseURL !== 'string' || !options.baseURL.trim()) throw new TypeError('baseURL provider wajib diisi.');
  let url: URL;
  try { url = new URL(options.baseURL); } catch { throw new TypeError('baseURL provider harus berupa URL absolut.'); }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') throw new TypeError('baseURL hanya mendukung HTTP atau HTTPS.');
  if (!Array.isArray(options.models) || options.models.length === 0 ||
      options.models.some((model) => typeof model !== 'string' || !model.trim()) ||
      new Set(options.models).size !== options.models.length) {
    throw new TypeError('Provider harus memiliki daftar model unik yang tidak kosong.');
  }
  if (options.apiKey !== undefined && typeof options.apiKey !== 'string') throw new TypeError('apiKey harus berupa string.');
  if (options.headers !== undefined && (!options.headers || typeof options.headers !== 'object' || Array.isArray(options.headers))) {
    throw new TypeError('headers harus berupa object.');
  }
  if (options.fetch !== undefined && typeof options.fetch !== 'function') throw new TypeError('fetch harus berupa function.');
}

export function createOpenAICompatibleProvider(options: OpenAICompatibleProviderOptions): AIProvider {
  validate(options);
  const base = options.baseURL.replace(/\/+$/, '');
  const url = base.endsWith('/chat/completions') ? base : base + '/chat/completions';
  const transport = options.fetch ?? globalThis.fetch;
  const models = Object.freeze([...options.models]);
  const capabilities: ProviderCapabilities = Object.freeze({ streaming: true, tools: false, embeddings: false });

  function headers(): Headers {
    const result = new Headers(options.headers as Record<string, string> | undefined);
    result.set('content-type', 'application/json');
    if (options.apiKey) result.set('authorization', `Bearer ${options.apiKey}`);
    return result;
  }

  function body(completion: CompletionOptions, streaming: boolean): string {
    return JSON.stringify({
      model: completion.model,
      messages: completion.messages,
      ...(streaming ? { stream: true } : {}),
      ...(completion.temperature === undefined ? {} : { temperature: completion.temperature }),
      ...(completion.maxTokens === undefined ? {} : { max_tokens: completion.maxTokens }),
      ...(completion.stop === undefined ? {} : { stop: completion.stop }),
    });
  }

  async function send(completion: CompletionOptions, streaming: boolean): Promise<Response> {
    const response = await transport(url, {
      method: 'POST',
      headers: headers(),
      ...(completion.signal === undefined ? {} : { signal: completion.signal }),
      body: body(completion, streaming),
    });
    if (!response.ok) throw new Error(`OpenAI-compatible endpoint mengembalikan HTTP ${response.status} ${response.statusText}.`.trim());
    return response;
  }

  async function complete(completion: CompletionOptions): Promise<CompletionResult> {
    const response = await send(completion, false);
    let payload: unknown;
    try { payload = await response.json(); }
    catch { throw new TypeError('Endpoint mengembalikan JSON completion yang tidak valid.'); }
    return parseCompletion(payload, completion.model);
  }

  async function* stream(completion: CompletionOptions): AsyncIterable<StreamChunk> {
    const response = await send(completion, true);
    if (!response.body) throw new TypeError('Endpoint streaming tidak menyediakan response body.');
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
          const parsed = parseSSELine(line);
          if (parsed) {
            yield parsed.chunk;
            if (parsed.terminal) return;
          }
          newline = buffer.indexOf('\n');
        }
        if (result.done) break;
      }
      if (buffer.trim()) {
        const parsed = parseSSELine(buffer.replace(/\r$/, ''));
        if (parsed) {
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
