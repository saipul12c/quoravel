import { describe, expect, it } from 'vitest';
import { MemorySessionStore, SessionManager } from './index.js';

describe('Session state isolation', () => {
  it('deep-clones nested session data on create and store boundaries', async () => {
    const store = new MemorySessionStore();
    const manager = new SessionManager(store, { generateId: () => 'session-1', now: () => 1000 });
    const input = { profile: { roles: ['reader'] }, flags: [{ enabled: true }] };
    const session = await manager.create(input);

    input.profile.roles.push('admin');
    session.data.profile = { roles: ['mutated-return-value'] };

    const loaded = await manager.load('session-1');
    expect(loaded?.data).toEqual({
      profile: { roles: ['reader'] },
      flags: [{ enabled: true }],
    });

    const loadedProfile = loaded!.data.profile as { roles: string[] };
    loadedProfile.roles.push('editor');
    const loadedAgain = await store.get('session-1');
    expect(loadedAgain?.data).toEqual({
      profile: { roles: ['reader'] },
      flags: [{ enabled: true }],
    });
  });

  it('validates TTL, clock and generated session IDs', async () => {
    const store = new MemorySessionStore();
    expect(() => new SessionManager(store, { ttl: 0 })).toThrow('TTL session');
    expect(() => new SessionManager(store, { ttl: Number.NaN })).toThrow('TTL session');

    const invalidClock = new SessionManager(store, { now: () => Number.NaN });
    await expect(invalidClock.create()).rejects.toThrow('Clock session');

    const invalidId = new SessionManager(store, { generateId: () => ' ' });
    await expect(invalidId.create()).rejects.toThrow('ID tidak valid');
  });
});
