/**
 * @quoravel/provider-google
 * Native Fetch adapter for the Google Gemini generateContent API.
 */
import type { AIProvider, CompletionOptions, CompletionResult, ProviderCapabilities, StreamChunk } from '@quoravel/ai-core';

export interface GoogleGeminiProviderOptions {
  readonly id: string;
  readonly apiKey: string;
  readonly models: readonly string[];
  readonly baseURL?: string;
  readonly fetch?: typeof fetch;
}

function record(value: unknown): Record<string, unknown> | undefined {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown> : undefined;
}

function tokenCount(value: unknown): number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : 0;
}

function validate(options: GoogleGeminiProviderOptions): void {
  if (!options || typeof options !== 'object') throw new TypeError('Opsi Google Gemini wajib berupa object.');
  if (typeof options.id !== 'string' || !options.id.trim() || options.id !== options.id.trim()) {
    throw new TypeError('ID provider Google tidak valid.');
  }
  if (typeof options.apiKey !== 'string' || !options.apiKey.trim()) throw new TypeError('apiKey Google wajib diisi.');
  if (!Array.isArray(options.models) || options.models.length === 0 ||
      options.models.some((model) => typeof model !== 'string' || !model.trim()) ||
      new Set(options.models).size !== options.models.length) {
    throw new TypeError('Daftar model Google harus unik dan tidak kosong.');
  }
  const baseURL = options.baseURL ?? 'https://generativelanguage.googleapis.com/v1beta';
  let url: URL;
  try { url = new URL(baseURL); } catch { throw new TypeError('baseURL Google harus berupa URL absolut.'); }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') throw new TypeError('baseURL Google hanya mendukung HTTP(S).');
  if (options.fetch !== undefined && typeof options.fetch !== 'function') throw new TypeError('fetch harus berupa function.');
}

function mapContents(completion: CompletionOptions): { systemInstruction?: { parts: { text: string }[] }; contents: { role: 'user' | 'model'; parts: { text: string }[] }[] } {
  const system = completion.messages.filter((message) => message.role === 'system').map((message) => message.content).join('\n');
  const contents = completion.messages.filter((message) => message.role !== 'system').map((message) => {
    if (message.role === 'tool') throw new TypeError('Pesan tool belum didukung oleh kontrak AI core untuk adapter Google.');
    return { role: message.role === 'assistant' ? 'model' as const : 'user' as const, parts: [{ text: message.content }] };
  });
  if (contents.length === 0) throw new TypeError('Gemini membutuhkan minimal satu pesan user/assistant.');
  return {
    ...(system ? { systemInstruction: { parts: [{ text: system }] } } : {}),
    contents,
  };
}

function finishReason(value: unknown): CompletionResult['finishReason'] {
  return value === 'MAX_TOKENS' ? 'length' : 'stop';
}

function responseText(root: Record<string, unknown>): string {
  const candidates = root.candidates;
  const candidate = Array.isArray(candidates) ? record(candidates[0]) : undefined;
  const content = record(candidate?.content);
  const parts = content?.parts;
  if (!Array.isArray(parts)) throw new TypeError('Respons Gemini tidak memiliki candidates[0].content.parts.');
  return parts.map((part) => {
    const item = record(part);
    return typeof item?.text === 'string' ? item.text : '';
  }).join('');
}

function parseResponse(payload: unknown, requestedModel: string): CompletionResult {
  const root = record(payload);
  if (!root) throw new TypeError('Respons Gemini tidak valid.');
  const candidates = root.candidates;
  const candidate = Array.isArray(candidates) ? record(candidates[0]) : undefined;
  if (!candidate) throw new TypeError('Respons Gemini tidak memiliki candidate.');
  const usage = record(root.usageMetadata);
  return {
    model: requestedModel,
    content: responseText(root),
    usage: {
      inputTokens: tokenCount(usage?.promptTokenCount),
      outputTokens: tokenCount(usage?.candidatesTokenCount),
    },
    finishReason: finishReason(candidate.finishReason),
  };
}

function parseStreamData(data: string): { chunk?: StreamChunk; terminal: boolean } | undefined {
  if (!data) return undefined;
  let payload: unknown;
  try { payload = JSON.parse(data); } catch { throw new TypeError('Event SSE Gemini bukan JSON yang valid.'); }
  const root = record(payload);
  if (!root) return undefined;
  const candidates = root.candidates;
  const candidate = Array.isArray(candidates) ? record(candidates[0]) : undefined;
  if (!candidate) return undefined;
  const content = record(candidate.content);
  const parts = Array.isArray(content?.parts) ? content.parts : [];
  const delta = parts.map((part) => {
    const item = record(part);
    return typeof item?.text === 'string' ? item.text : '';
  }).join('');
  const terminal = candidate.finishReason !== undefined && candidate.finishReason !== null;
  return delta || terminal ? { chunk: { delta, done: terminal }, terminal } : undefined;
}

export function createGoogleGeminiProvider(options: GoogleGeminiProviderOptions): AIProvider {
  validate(options);
  const baseURL = (options.baseURL ?? 'https://generativelanguage.googleapis.com/v1beta').replace(/\/+$/, '');
  const transport = options.fetch ?? globalThis.fetch;
  const models = Object.freeze([...options.models]);
  const capabilities: ProviderCapabilities = Object.freeze({ streaming: true, tools: false, embeddings: false });

  function headers(): Headers {
    return new Headers({ 'content-type': 'application/json', 'x-goog-api-key': options.apiKey });
  }

  function requestBody(completion: CompletionOptions): string {
    const mapped = mapContents(completion);
    return JSON.stringify({
      ...mapped,
      ...(completion.temperature === undefined && completion.maxTokens === undefined && completion.stop === undefined
        ? {} : {
          generationConfig: {
            ...(completion.temperature === undefined ? {} : { temperature: completion.temperature }),
            ...(completion.maxTokens === undefined ? {} : { maxOutputTokens: completion.maxTokens }),
            ...(completion.stop === undefined ? {} : { stopSequences: completion.stop }),
          },
        }),
    });
  }

  async function send(completion: CompletionOptions, streaming: boolean): Promise<Response> {
    const method = streaming ? 'streamGenerateContent?alt=sse' : 'generateContent';
    const url = `${baseURL}/models/${encodeURIComponent(completion.model)}:${method}`;
    const response = await transport(url, {
      method: 'POST',
      headers: headers(),
      ...(completion.signal === undefined ? {} : { signal: completion.signal }),
      body: requestBody(completion),
    });
    if (!response.ok) throw new Error(`Google Gemini API mengembalikan HTTP ${response.status} ${response.statusText}.`.trim());
    return response;
  }

  async function complete(completion: CompletionOptions): Promise<CompletionResult> {
    const response = await send(completion, false);
    let payload: unknown;
    try { payload = await response.json(); } catch { throw new TypeError('Respons Gemini bukan JSON yang valid.'); }
    return parseResponse(payload, completion.model);
  }

  async function* stream(completion: CompletionOptions): AsyncIterable<StreamChunk> {
    const response = await send(completion, true);
    if (!response.body) throw new TypeError('Gemini tidak menyediakan response body untuk streaming.');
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
            const parsed = parseStreamData(line.slice(5).trim());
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
        const parsed = parseStreamData(buffer.trim().slice(5).trim());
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
