import type {
  AIProvider,
  CompletionOptions,
  CompletionResult,
} from './index.js';

export interface QAEProviderOptions {
  baseUrl?: string;
  /** Server-side only. Never expose this token to browser code. */
  apiKey?: string;
  models: readonly string[];
  fetch?: typeof fetch;
  /** Maximum time to wait for a local inference response, in milliseconds. */
  timeoutMs?: number;
}

interface QAECompletionPayload {
  model?: unknown;
  choices?: Array<{
    message?: { content?: unknown };
    finish_reason?: unknown;
  }>;
  usage?: { prompt_tokens?: unknown; completion_tokens?: unknown } | null;
  error?: { message?: unknown };
}

/** Connects Quoravel's AIProvider contract to the local QAE HTTP service. */
export class QAEProvider implements AIProvider {
  readonly id = 'quoravel-agent-engine';
  readonly capabilities = { streaming: false, tools: false, embeddings: false } as const;
  readonly models: readonly string[];
  private readonly baseUrl: string;
  private readonly apiKey: string | undefined;
  private readonly fetchImpl: typeof fetch;
  private readonly timeoutMs: number;

  constructor(options: QAEProviderOptions) {
    if (!Array.isArray(options.models) || options.models.length === 0
      || [...options.models].some((model) => typeof model !== 'string' || !model.trim()
        || model !== model.trim())) {
      throw new TypeError('QAEProvider membutuhkan daftar model berupa string non-empty yang valid.');
    }
    const baseUrl = options.baseUrl ?? 'http://127.0.0.1:8765';
    if (typeof baseUrl !== 'string' || !baseUrl.trim()) {
      throw new TypeError('QAEProvider baseUrl harus berupa URL HTTP(S) absolut.');
    }
    let parsedBaseUrl: URL;
    try {
      parsedBaseUrl = new URL(baseUrl);
    } catch {
      throw new TypeError('QAEProvider baseUrl harus berupa URL HTTP(S) absolut.');
    }
    if (!['http:', 'https:'].includes(parsedBaseUrl.protocol)
      || parsedBaseUrl.username || parsedBaseUrl.password
      || parsedBaseUrl.search || parsedBaseUrl.hash) {
      throw new TypeError('QAEProvider baseUrl hanya boleh menggunakan URL HTTP(S) tanpa kredensial, query, atau fragment.');
    }
    if (options.apiKey !== undefined
      && (typeof options.apiKey !== 'string' || !options.apiKey.trim())) {
      throw new TypeError('QAEProvider apiKey harus berupa string non-empty jika disediakan.');
    }
    const fetchImpl = options.fetch === undefined ? globalThis.fetch : options.fetch;
    if (typeof fetchImpl !== 'function') {
      throw new TypeError('QAEProvider fetch harus berupa fungsi.');
    }
    this.models = [...new Set(options.models)];
    this.baseUrl = parsedBaseUrl.toString().replace(/\/+$/, '');
    this.apiKey = options.apiKey;
    this.fetchImpl = fetchImpl;
    this.timeoutMs = options.timeoutMs ?? 120_000;
    if (!Number.isSafeInteger(this.timeoutMs) || this.timeoutMs < 1) {
      throw new TypeError('QAEProvider timeoutMs harus berupa bilangan bulat positif.');
    }
  }

  async complete(options: CompletionOptions): Promise<CompletionResult> {
    if (!this.models.includes(options.model)) {
      throw new Error(`QAE tidak dikonfigurasi untuk model "${options.model}".`);
    }
    const headers = new Headers({
      'content-type': 'application/json',
      accept: 'application/json',
    });
    if (this.apiKey) headers.set('authorization', `Bearer ${this.apiKey}`);
    const signal = AbortSignal.timeout(this.timeoutMs);
    let response: Response;
    try {
      response = await this.fetchImpl(`${this.baseUrl}/v1/chat/completions`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ model: options.model, messages: options.messages }),
        signal,
      });
    } catch (error) {
      if (signal.aborted) {
        throw new Error(`QAE inference melewati batas waktu ${this.timeoutMs} ms.`);
      }
      throw error;
    }
    let payload: QAECompletionPayload;
    try {
      payload = await response.json() as QAECompletionPayload;
    } catch {
      throw new Error(`QAE mengembalikan respons non-JSON (HTTP ${response.status}).`);
    }
    if (!response.ok) {
      const message = typeof payload.error?.message === 'string'
        ? payload.error.message
        : `QAE request gagal (HTTP ${response.status}).`;
      throw new Error(message);
    }
    const choice = payload.choices?.[0];
    if (typeof choice?.message?.content !== 'string') {
      throw new Error('QAE tidak mengembalikan konten completion yang valid.');
    }
    const usage = payload.usage;
    const inputTokens = typeof usage?.prompt_tokens === 'number' ? usage.prompt_tokens : 0;
    const outputTokens = typeof usage?.completion_tokens === 'number' ? usage.completion_tokens : 0;
    return {
      model: typeof payload.model === 'string' ? payload.model : options.model,
      content: choice.message.content,
      usage: { inputTokens, outputTokens },
      finishReason: choice.finish_reason === 'length' ? 'length' : 'stop',
    };
  }
}
