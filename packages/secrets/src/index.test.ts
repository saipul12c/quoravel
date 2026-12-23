import { describe, expect, it } from 'vitest';
import { SecretStore, decryptSecret, encryptSecret, parseSecretReference } from './index.js';

describe('SecretStore', () => {
  it('keeps stored versions isolated from set() results and list() snapshots', () => {
    const store = new SecretStore(() => 100);
    const created = store.set('payments/api-key', 'secret-v1');
    created.value = 'mutated';
    const listed = store.list();
    listed[0]!.versions[0]!.value = 'mutated-again';
    listed[0]!.versions.push({ version: 99, value: 'injected', createdAt: 100 });

    expect(store.get('payments/api-key')).toBe('secret-v1');
    expect(store.get('payments/api-key', 99)).toBeUndefined();
  });

  it('increments versions and supports deleting a secret', () => {
    const store = new SecretStore(() => 123);
    expect(store.set('service', 'one').version).toBe(1);
    expect(store.set('service', 'two').version).toBe(2);
    expect(store.get('service')).toBe('two');
    expect(store.get('service', 1)).toBe('one');
    expect(store.delete('service')).toBe(true);
    expect(store.get('service')).toBeUndefined();
  });
});

describe('secret references and encryption', () => {
  it('parses versioned secret references and rejects invalid schemes or versions', () => {
    expect(parseSecretReference('secret://payments/api-key?version=2')).toEqual({
      name: 'payments/api-key',
      version: 2,
    });
    expect(() => parseSecretReference('https://example.test/key')).toThrow();
    expect(() => parseSecretReference('secret://key?version=0')).toThrow();
  });

  it('encrypts and decrypts with authenticated AES-GCM payloads', async () => {
    const encrypted = await encryptSecret('sensitive-value', 'test-key-material');
    await expect(decryptSecret(encrypted, 'test-key-material')).resolves.toBe('sensitive-value');
    await expect(decryptSecret(encrypted, 'wrong-key-material')).rejects.toThrow();
  });
});
