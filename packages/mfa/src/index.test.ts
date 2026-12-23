import { describe, expect, it } from 'vitest';
import { generateTotp, verifyTotp } from './index.js';

const secret = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ';

describe('TOTP validation', () => {
  it('continues to generate RFC-compatible six-digit codes', async () => {
    await expect(generateTotp(secret, { now: 59_000 })).resolves.toBe('287082');
  });

  it('rejects invalid periods, digit counts, and timestamps', async () => {
    await expect(generateTotp(secret, { period: 0 })).rejects.toThrow(/period/);
    await expect(generateTotp(secret, { period: 1.5 })).rejects.toThrow(/period/);
    await expect(generateTotp(secret, { digits: 7 })).rejects.toThrow(/digits/);
    await expect(generateTotp(secret, { now: Number.NaN })).rejects.toThrow(/timestamp/);
  });

  it('validates verification window and secret/code shape', async () => {
    await expect(verifyTotp(secret, '123456', { window: -1 })).rejects.toThrow(/window/);
    await expect(verifyTotp(secret, '123456', { window: 11 })).rejects.toThrow(/window/);
    await expect(verifyTotp('', '123456')).rejects.toThrow(/secret/);
    await expect(verifyTotp(secret, '12x456')).resolves.toBe(false);
    await expect(verifyTotp(secret, '12345')).resolves.toBe(false);
  });

  it('supports eight-digit codes', async () => {
    const code = await generateTotp(secret, { now: 59_000, digits: 8 });
    expect(code).toMatch(/^\d{8}$/);
    await expect(verifyTotp(secret, code, { now: 59_000, digits: 8, window: 0 })).resolves.toBe(true);
  });
});
