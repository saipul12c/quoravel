import { describe, expect, it } from 'vitest';
import { createIdentity, IdentityStore } from './index.js';

describe('IdentityStore defensive snapshots', () => {
  it('clones input and output roles and external identities', () => {
    const store = new IdentityStore();
    const input = createIdentity({ email: 'User@example.test', roles: ['user'], now: 1 });
    store.add(input);
    input.roles.push('admin');
    input.externalIds.push({ provider: 'oidc', subject: 'external-1' });

    const first = store.get(input.id)!;
    expect(first.roles).toEqual(['user']);
    expect(first.externalIds).toEqual([]);
    first.roles.push('owner');
    first.externalIds.push({ provider: 'saml', subject: 'external-2' });

    const listed = store.list()[0]!;
    expect(listed.roles).toEqual(['user']);
    expect(listed.externalIds).toEqual([]);
  });

  it('returns isolated snapshots from link and external identity lookup', () => {
    const store = new IdentityStore();
    const identity = createIdentity({ email: 'link@example.test', now: 1 });
    store.add(identity);
    const linked = store.link(identity.id, { provider: 'oidc', subject: 'subject-1' });
    linked.externalIds[0]!.subject = 'mutated';

    const found = store.findByExternalId('oidc', 'subject-1');
    expect(found?.externalIds[0]?.subject).toBe('subject-1');
    found!.roles.push('admin');
    expect(store.get(identity.id)?.roles).toEqual([]);
  });
});
