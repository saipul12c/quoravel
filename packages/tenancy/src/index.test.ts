import { describe, expect, it } from 'vitest';
import { TenantRegistry } from './index.js';

describe('TenantRegistry domain resolution', () => {
  it('normalizes hostname casing and a trailing dot', () => {
    const registry = new TenantRegistry();
    registry.register({ id: 'acme', name: 'Acme', isolation: 'shared', domain: 'ACME.example.com.' });

    expect(registry.resolve('acme.example.com').id).toBe('acme');
    expect(registry.resolve('AcMe.Example.Com.').id).toBe('acme');
  });

  it('rejects duplicate domains after normalization', () => {
    const registry = new TenantRegistry();
    registry.register({ id: 'one', name: 'One', isolation: 'shared', domain: 'acme.example.com' });
    expect(() => registry.register({
      id: 'two',
      name: 'Two',
      isolation: 'shared',
      domain: 'ACME.EXAMPLE.COM.',
    })).toThrow(/sudah dipakai/);
  });

  it('rejects malformed tenant domains', () => {
    const registry = new TenantRegistry();
    expect(() => registry.register({ id: 'bad', name: 'Bad', isolation: 'shared', domain: 'bad domain' }))
      .toThrow(/Domain tenant tidak valid/);
  });
});

describe('TenantRegistry record isolation', () => {
  it('copies metadata on input and on returned tenant records', () => {
    const registry = new TenantRegistry();
    const metadata = { plan: 'starter' };
    const created = registry.register({
      id: 'isolated', name: 'Isolated', isolation: 'shared', metadata,
    });
    metadata.plan = 'mutated-input';
    (created.metadata as Record<string, string>).plan = 'mutated-return';
    (registry.resolve('isolated').metadata as Record<string, string>).plan = 'mutated-resolve';
    (registry.list()[0]!.metadata as Record<string, string>).plan = 'mutated-list';
    expect(registry.resolve('isolated').metadata?.plan).toBe('starter');
  });
});
