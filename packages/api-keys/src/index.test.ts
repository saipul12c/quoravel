import { describe, expect, it } from 'vitest';
import { ApiKeyManager } from './index.js';

describe('ApiKeyManager', () => {
  it('does not expose mutable internal scope records', async () => {
    const manager = new ApiKeyManager();
    const scopes = [{ resource: 'posts', actions: ['read'] }];
    const issued = await manager.issue({ name: 'integration', scopes });

    scopes[0]!.actions.push('delete');
    issued.record.scopes[0]!.actions.push('delete');
    expect((await manager.verify(issued.key, { resource: 'posts', actions: ['delete'] })).valid).toBe(false);

    const listed = manager.list();
    listed[0]!.scopes[0]!.actions.push('delete');
    expect((await manager.verify(issued.key, { resource: 'posts', actions: ['delete'] })).valid).toBe(false);

    const verified = await manager.verify(issued.key);
    if (verified.valid) verified.record.scopes[0]!.actions.push('delete');
    expect((await manager.verify(issued.key, { resource: 'posts', actions: ['delete'] })).valid).toBe(false);
  });

  it('rejects invalid names, TTLs and scopes', async () => {
    const manager = new ApiKeyManager();
    await expect(manager.issue({ name: '  ' })).rejects.toThrow(/Nama API key/);
    await expect(manager.issue({ name: 'test', ttlSeconds: Number.NaN })).rejects.toThrow(/TTL API key/);
    await expect(manager.issue({ name: 'test', ttlSeconds: 0 })).rejects.toThrow(/TTL API key/);
    await expect(manager.issue({ name: 'test', scopes: [{ resource: 'posts', actions: [] }] })).rejects.toThrow(/minimal satu action/);
  });

  it('returns detached records while retaining revoke semantics', async () => {
    const manager = new ApiKeyManager();
    const issued = await manager.issue({ name: 'worker' });
    expect(manager.revoke(issued.record.id)).toBe(true);
    expect((await manager.verify(issued.key)).valid).toBe(false);
  });
});
