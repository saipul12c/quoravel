/**
 * @quoravel/payments
 *
 * Provider-agnostic payment abstraction: intents, capture, refunds, and
 * an in-memory provider for local development.
 */

export type PaymentStatus = 'pending' | 'captured' | 'failed' | 'refunded';

export interface PaymentIntentInput {
  /** Amount in the currency's minor unit (for example, cents). */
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
  /** Partial refund in the currency's minor unit; defaults to the remaining amount. */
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

/** In-memory provider for development and tests only; not a real payment integration. */
export function createMemoryProvider(name = 'memory'): PaymentProvider {
  let sequence = 0;
  const intents = new Map<string, PaymentIntent>();
  const refundedAmounts = new Map<string, number>();
  const nextId = (prefix: string): string => `${prefix}_${(sequence += 1)}`;

  return {
    name,
    async createIntent(input) {
      if (!Number.isSafeInteger(input.amount) || input.amount <= 0) {
        throw new RangeError('Payment amount must be a positive safe integer in the currency minor unit.');
      }
      if (typeof input.currency !== 'string' || !/^[A-Za-z]{3}$/.test(input.currency)) {
        throw new TypeError('Payment currency must be a three-letter ISO 4217 code.');
      }
      const intent: PaymentIntent = {
        id: nextId('pi'),
        amount: input.amount,
        currency: input.currency.toUpperCase(),
        status: 'pending',
        metadata: { ...(input.metadata ?? {}) },
        createdAt: new Date().toISOString(),
        ...(input.reference === undefined ? {} : { reference: input.reference }),
      };
      intents.set(intent.id, intent);
      refundedAmounts.set(intent.id, 0);
      return { ...intent, metadata: { ...intent.metadata } };
    },
    async capture(intentId) {
      const intent = intents.get(intentId);
      if (!intent) throw new Error(`Payment intent "${intentId}" tidak ditemukan.`);
      if (intent.status !== 'pending') throw new Error(`Payment intent tidak dapat di-capture dari status "${intent.status}".`);
      const captured: PaymentIntent = { ...intent, status: 'captured', metadata: { ...intent.metadata } };
      intents.set(intentId, captured);
      return { ...captured, metadata: { ...captured.metadata } };
    },
    async refund(request) {
      const intent = intents.get(request.intentId);
      if (!intent) throw new Error(`Payment intent "${request.intentId}" tidak ditemukan.`);
      if (intent.status !== 'captured') throw new Error('Refund hanya diizinkan untuk payment yang sudah captured dan belum lunas direfund.');
      const alreadyRefunded = refundedAmounts.get(intent.id) ?? 0;
      const amount = request.amount ?? intent.amount - alreadyRefunded;
      if (!Number.isSafeInteger(amount) || amount <= 0) {
        throw new RangeError('Refund amount must be a positive safe integer.');
      }
      if (alreadyRefunded + amount > intent.amount) {
        throw new RangeError('Total refund tidak boleh melebihi jumlah pembayaran.');
      }
      const totalRefunded = alreadyRefunded + amount;
      refundedAmounts.set(intent.id, totalRefunded);
      if (totalRefunded === intent.amount) intents.set(intent.id, { ...intent, status: 'refunded' });
      return {
        id: nextId('re'),
        intentId: intent.id,
        amount,
        createdAt: new Date().toISOString(),
        ...(request.reason === undefined ? {} : { reason: request.reason }),
      };
    },
  };
}
