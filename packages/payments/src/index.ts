/**
 * @quoravel/payments
 *
 * Provider-agnostic payment abstraction: intents, capture, refunds, and
 * an in-memory provider for local development.
 */

export type PaymentStatus = 'pending' | 'captured' | 'failed' | 'refunded';

export interface PaymentIntentInput {
  readonly amount: number;
  readonly currency: string;
  readonly reference?: string;
  readonly metadata?: Readonly<Record<string, string>>;
}

export interface PaymentIntent {
  readonly id: string;
  readonly amount: number;
  readonly currency: string;
  readonly status: PaymentStatus;
  readonly reference?: string;
  readonly metadata: Readonly<Record<string, string>>;
  readonly createdAt: string;
}

export interface RefundRequest {
  readonly intentId: string;
  readonly amount?: number;
  readonly reason?: string;
}

export interface Refund {
  readonly id: string;
  readonly intentId: string;
  readonly amount: number;
  readonly reason?: string;
  readonly createdAt: string;
}

export interface PaymentProvider {
  readonly name: string;
  createIntent(input: PaymentIntentInput): Promise<PaymentIntent>;
  capture(intentId: string): Promise<PaymentIntent>;
  refund(request: RefundRequest): Promise<Refund>;
}

export class ProviderRegistry {
  private readonly providers = new Map<string, PaymentProvider>();

  register(provider: PaymentProvider): this {
    if (this.providers.has(provider.name)) throw new Error(`Provider "${provider.name}" sudah terdaftar.`);
    this.providers.set(provider.name, provider);
    return this;
  }

  has(name: string): boolean {
    return this.providers.has(name);
  }

  get(name: string): PaymentProvider {
    const provider = this.providers.get(name);
    if (!provider) throw new Error(`Provider pembayaran "${name}" tidak ditemukan.`);
    return provider;
  }

  names(): string[] {
    return [...this.providers.keys()];
  }
}

/** In-memory provider for development and tests. */
export function createMemoryProvider(name = 'memory'): PaymentProvider {
  let sequence = 0;
  const intents = new Map<string, PaymentIntent>();
  const nextId = (prefix: string): string => `${prefix}_${(sequence += 1)}`;

  return {
    name,
    async createIntent(input) {
      const intent: PaymentIntent = {
        id: nextId('pi'),
        amount: input.amount,
        currency: input.currency,
        status: 'pending',
        metadata: input.metadata ?? {},
        createdAt: new Date().toISOString(),
        ...(input.reference === undefined ? {} : { reference: input.reference }),
      };
      intents.set(intent.id, intent);
      return intent;
    },
    async capture(intentId) {
      const intent = intents.get(intentId);
      if (!intent) throw new Error(`Payment intent "${intentId}" tidak ditemukan.`);
      const captured: PaymentIntent = { ...intent, status: 'captured' };
      intents.set(intentId, captured);
      return captured;
    },
    async refund(request) {
      const intent = intents.get(request.intentId);
      if (!intent) throw new Error(`Payment intent "${request.intentId}" tidak ditemukan.`);
      intents.set(intent.id, { ...intent, status: 'refunded' });
      return {
        id: nextId('re'),
        intentId: intent.id,
        amount: request.amount ?? intent.amount,
        createdAt: new Date().toISOString(),
        ...(request.reason === undefined ? {} : { reason: request.reason }),
      };
    },
  };
}
