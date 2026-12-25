import { describe, expect, it } from 'vitest';
import { ConsentLedger, highestClassification, isExpired, isSensitive, redact, requiresErasure } from './index.js';

describe('compliance helpers', () => {
  it('classifies data, selects highest sensitivity, and checks retention', () => {
    expect(isSensitive('restricted')).toBe(true);
    expect(isSensitive('internal')).toBe(false);
    expect(highestClassification(['public', 'confidential', 'restricted'])).toBe('restricted');
    expect(requiresErasure('gdpr')).toBe(true);
    expect(requiresErasure('hipaa')).toBe(false);
    expect(isExpired('2020-01-01T00:00:00.000Z', { classification: 'internal', retainDays: 1 }, new Date('2020-01-03T00:00:00.000Z'))).toBe(true);
    expect(() => isExpired('not-a-date', { classification: 'public', retainDays: 1 })).toThrow();
  });

  it('redacts selected PII types', () => {
    expect(redact('email a@example.test card 1234 5678 9012 3456', ['email', 'card'])).toBe(
      'email [redacted:email] card [redacted:card]',
    );
  });

  it('keeps consent records isolated from return values and history snapshots', () => {
    const ledger = new ConsentLedger();
    const granted = ledger.grant('user-1', 'analytics', new Date('2025-01-01T00:00:00.000Z'));
    (granted as { granted: boolean }).granted = false;
    const history = ledger.history('user-1');
    (history[0] as { purpose: string }).purpose = 'changed';
    expect(ledger.has('user-1', 'analytics')).toBe(true);
    expect(ledger.history('user-1')[0]?.purpose).toBe('analytics');
    ledger.revoke('user-1', 'analytics');
    expect(ledger.has('user-1', 'analytics')).toBe(false);
    expect(() => ledger.grant('', 'analytics')).toThrow();
  });
});
