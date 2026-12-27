export { QAEProvider } from './qae-provider.js';
export type { QAEProviderOptions } from './qae-provider.js';

/**
 * @quoravel/ai-core
 *
 * Provider-agnostic AI primitives: chat messages, completion options and a
 * registry that routes a request to the first provider that owns a model.
 *
 * No vendor SDK is bundled here; providers are plain objects supplied by the
 * application.
 */

export type MessageRole = 'system' | 'user' | 'assistant' | 'tool';

export interface ChatMessage {
  role: MessageRole;
  content: string;
  /** Tool call id when `role` is `tool`. */
  toolCallId?: string;
}

export interface CompletionOptions {
  model: string;
  messages: readonly ChatMessage[];
  temperature?: number;
  maxTokens?: number;
  stop?: readonly string[];
  /** Cancels the provider request or stream when supported by the adapter. */
  signal?: AbortSignal;
}

export interface TokenUsage {
  inputTokens: number;
  outputTokens: number;
}

export type FinishReason = 'stop' | 'length' | 'tool-calls' | 'error';

export interface CompletionResult {
  model: string;
  content: string;
  usage: TokenUsage;
  finishReason: FinishReason;
}

export interface StreamChunk {
  delta: string;
  done: boolean;
}

export interface ProviderCapabilities {
  streaming: boolean;
  tools: boolean;
  embeddings: boolean;
}

export interface AIProvider {
  readonly id: string;
  readonly models: readonly string[];
  readonly capabilities: ProviderCapabilities;
  complete(options: CompletionOptions): Promise<CompletionResult>;
  stream?(options: CompletionOptions): AsyncIterable<StreamChunk>;
}

export type AIErrorCode = 'no-provider' | 'unsupported' | 'provider-failed';

export class AIError extends Error {
  constructor(message: string, readonly code: AIErrorCode) {
    super(message);
    this.name = 'AIError';
  }
}

export class ProviderRegistry {
  private readonly providers = new Map<string, AIProvider>();

  register(provider: AIProvider): this {
    if (!provider.id.trim()) throw new AIError('Id provider tidak boleh kosong.', 'unsupported');
    this.providers.set(provider.id, provider);
    return this;
  }

  unregister(id: string): boolean {
    return this.providers.delete(id);
  }

  get(id: string): AIProvider | undefined {
    return this.providers.get(id);
  }

  list(): AIProvider[] {
    return [...this.providers.values()];
  }

  /** First registered provider that lists `model`. */
  resolve(model: string): AIProvider {
    for (const provider of this.providers.values()) {
      if (provider.models.includes(model)) return provider;
    }
    throw new AIError(`Tidak ada provider untuk model "${model}".`, 'no-provider');
  }

  async complete(options: CompletionOptions): Promise<CompletionResult> {
    return this.resolve(options.model).complete(options);
  }

  async *stream(options: CompletionOptions): AsyncIterable<StreamChunk> {
    const provider = this.resolve(options.model);
    if (!provider.stream) throw new AIError(`Provider "${provider.id}" tidak mendukung streaming.`, 'unsupported');
    yield* provider.stream(options);
  }
}

export function createProviderRegistry(providers: readonly AIProvider[] = []): ProviderRegistry {
  const registry = new ProviderRegistry();
  for (const provider of providers) registry.register(provider);
  return registry;
}
