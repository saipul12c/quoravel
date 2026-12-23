import { describe, expect, it } from 'vitest';
import { PasskeyRegistry, buildRegistrationOptions, createChallenge } from './index.js';

const record = () => ({
  id: 'credential-1',
  userId: 'user-1',
  publicKey: 'public-key',
  signCount: 2,
  createdAt: 100,
  lastUsedAt: null,
});

describe('PasskeyRegistry', () => {
  it('copies records on insert and when listing', () => {
    const registry = new PasskeyRegistry();
    const input = record();
    registry.add(input);
    input.publicKey = 'changed';
    const listed = registry.listForUser('user-1');
    listed[0]!.publicKey = 'also-changed';
    expect(registry.listForUser('user-1')[0]?.publicKey).toBe('public-key');
  });

  it('validates counters and timestamps', () => {
    const registry = new PasskeyRegistry();
    expect(() => registry.add({ ...record(), signCount: -1 })).toThrow(/counter/);
    registry.add(record());
    expect(() => registry.touch('credential-1', 3, Number.NaN)).toThrow(/timestamp/);
    expect(registry.touch('credential-1', 3, 200)).toBe(true);
    expect(registry.touch('credential-1', 3, 300)).toBe(false);
  });
});

describe('passkey option builders', () => {
  it('requires sensible challenge lengths and timeout values', () => {
    expect(() => createChallenge(8)).toThrow(/challenge/);
    expect(() => createChallenge(1.5)).toThrow(/challenge/);
    expect(() => buildRegistrationOptions({
      rpId: 'example.test',
      rpName: 'Example',
      user: { id: 'u1', name: 'user', displayName: 'User' },
      timeout: 0,
    })).toThrow(/Timeout/);
  });

  it('does not expose the caller user object by reference', () => {
    const user = { id: 'u1', name: 'user', displayName: 'User' };
    const options = buildRegistrationOptions({ rpId: 'example.test', rpName: 'Example', user });
    user.name = 'changed';
    expect(options.user.name).toBe('user');
  });
});
