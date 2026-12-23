import { describe, expect, it } from 'vitest';
import { createMemoryProvider } from './index.js';

describe('memory payment provider invariants', () => {
  it('validates amount and ISO currency format', async () => {
    const provider = createMemoryProvider();
    await expect(provider.createIntent({ amount: 0, currency: 'USD' })).rejects.toThrow(/amount/);
    await expect(provider.createIntent({ amount: 1.5, currency: 'USD' })).rejects.toThrow(/amount/);
    await expect(provider.createIntent({ amount: Number.MAX_SAFE_INTEGER + 1, currency: 'USD' })).rejects.toThrow(/amount/);
    await expect(provider.createIntent({ amount: 100, currency: 'US' })).rejects.toThrow(/currency/);
    await expect(provider.createIntent({ amount: 100, currency: 'USDD' })).rejects.toThrow(/currency/);
  });

  it('requires a pending intent for capture and prevents duplicate capture', async () => {
    const provider = createMemoryProvider();
    const intent = await provider.createIntent({ amount: 1_000, currency: 'idr' });
    expect(intent.currency).toBe('IDR');
    expect((await provider.capture(intent.id)).status).toBe('captured');
    await expect(provider.capture(intent.id)).rejects.toThrow(/status/);
  });

  it('allows partial refunds only after capture and caps cumulative refunds', async () => {
    const provider = createMemoryProvider();
    const intent = await provider.createIntent({ amount: 1_000, currency: 'IDR' });
    await expect(provider.refund({ intentId: intent.id, amount: 100 })).rejects.toThrow(/captured/);
    await provider.capture(intent.id);

    await expect(provider.refund({ intentId: intent.id, amount: 0 })).rejects.toThrow(/amount/);
    await expect(provider.refund({ intentId: intent.id, amount: 1_001 })).rejects.toThrow(/melebihi/);
    await expect(provider.refund({ intentId: intent.id, amount: 400 })).resolves.toMatchObject({ amount: 400 });
    await expect(provider.refund({ intentId: intent.id, amount: 600 })).resolves.toMatchObject({ amount: 600 });
    await expect(provider.refund({ intentId: intent.id, amount: 1 })).rejects.toThrow(/captured/);
  });

  it('defaults a refund to the remaining captured amount', async () => {
    const provider = createMemoryProvider();
    const intent = await provider.createIntent({ amount: 900, currency: 'USD' });
    await provider.capture(intent.id);
    await provider.refund({ intentId: intent.id, amount: 200 });
    await expect(provider.refund({ intentId: intent.id })).resolves.toMatchObject({ amount: 700 });
  });
});
