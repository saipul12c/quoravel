import { describe, expect, it, vi } from 'vitest';
import { ProviderRegistry } from './index.js';

describe('ProviderRegistry', () => {
  it('registers and boots providers in priority order exactly once', async () => {
    const calls: string[] = [];
    const container = { bind: vi.fn(), resolve: vi.fn() };
    const registry = new ProviderRegistry(container)
      .add({
        name: 'late',
        priority: 20,
        register: () => { calls.push('reg-late'); },
        boot: () => { calls.push('boot-late'); },
      })
      .add({
        name: 'early',
        priority: 1,
        register: () => { calls.push('reg-early'); },
        boot: () => { calls.push('boot-early'); },
      });

    expect(await registry.bootAll()).toBeGreaterThan(0);
    expect(calls).toEqual(['reg-early', 'reg-late', 'boot-early', 'boot-late']);
    await registry.bootAll();
    expect(calls).toHaveLength(4);
  });

  it('supports deferred providers and duplicate protection', async () => {
    const registry = new ProviderRegistry({ bind: () => {}, resolve: () => undefined })
      .add({ name: 'lazy', deferred: true, boot: () => {} });
    expect(await registry.boot('lazy')).toBe(true);
    expect(await registry.boot('lazy')).toBe(false);
    expect(() => registry.add({ name: 'lazy' })).toThrow('sudah terdaftar');
  });
});
