import { mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { CommandExecutor, CommandRegistry, registerProvider, createFilesystemProvider } from './index.js';

describe('first-party filesystem provider', () => {
  let root: string | undefined;
  afterEach(async () => { if (root) await rm(root, { recursive: true, force: true }); root = undefined; });

  it('confines list/read/create operations and requires approval for writes', async () => {
    root = await mkdtemp(join(tmpdir(), 'quoravel-ucs-'));
    const registry = new CommandRegistry();
    const provider = registerProvider(registry, createFilesystemProvider({ root, maxReadBytes: 128 }));
    const executor = new CommandExecutor(registry);
    const policy = { authorize: () => true };
    const denied = await executor.execute('filesystem:create-file', { path: 'hello.txt', content: 'hello' }, { policy });
    expect(denied.code).toBe('APPROVAL_REQUIRED');
    const created = await executor.execute('filesystem:create-file', { path: 'hello.txt', content: 'hello' }, { policy: { ...policy, approve: () => true } });
    expect(created.ok).toBe(true);
    expect(await readFile(join(root, 'hello.txt'), 'utf8')).toBe('hello');
    const read = await executor.execute('filesystem:read', { path: 'hello.txt' }, { policy });
    expect(read.ok).toBe(true);
    expect((read.data as { content: string }).content).toBe('hello');
    const traversal = await executor.execute('filesystem:read', { path: '../outside.txt' }, { policy });
    expect(traversal.ok).toBe(false);
    const outside = await mkdtemp(join(tmpdir(), 'quoravel-outside-'));
    try {
      await writeFile(join(outside, 'secret.txt'), 'secret');
      await symlink(outside, join(root, 'escape'));
      const symlinkEscape = await executor.execute('filesystem:read', { path: 'escape/secret.txt' }, { policy });
      expect(symlinkEscape.ok).toBe(false);
    } finally { await rm(outside, { recursive: true, force: true }); }
    const listing = await executor.execute('filesystem:list', {}, { policy });
    expect(listing.ok).toBe(true);
    provider.dispose();
  });
});


describe('filesystem provider input and resource boundaries', () => {
  let root: string | undefined;
  afterEach(async () => { if (root) await rm(root, { recursive: true, force: true }); root = undefined; });

  it('rejects invalid root and byte limits before provider registration', () => {
    expect(() => createFilesystemProvider({ root: '' })).toThrow();
    expect(() => createFilesystemProvider({ root: 'x', maxReadBytes: 0 })).toThrow();
    expect(() => createFilesystemProvider({ root: 'x', maxReadBytes: 1.5 })).toThrow();
    expect(() => createFilesystemProvider({ root: 'x', maxReadBytes: Number.POSITIVE_INFINITY })).toThrow();
  });

  it('rejects absolute paths, traversal, null bytes and missing files', async () => {
    root = await mkdtemp(join(tmpdir(), 'quoravel-ucs-path-'));
    const registry = new CommandRegistry();
    registerProvider(registry, createFilesystemProvider({ root }));
    const executor = new CommandExecutor(registry);
    const policy = { authorize: () => true };
    for (const path of ['/etc/passwd', '../outside', 'nested/../../outside', 'bad\\0name', 'missing.txt']) {
      const result = await executor.execute('filesystem:read', { path }, { policy });
      expect(result.ok).toBe(false);
    }
  });

  it('does not overwrite an existing file and enforces UTF-8 byte limits', async () => {
    root = await mkdtemp(join(tmpdir(), 'quoravel-ucs-write-'));
    await writeFile(join(root, 'existing.txt'), 'original');
    const registry = new CommandRegistry();
    registerProvider(registry, createFilesystemProvider({ root, maxReadBytes: 4 }));
    const executor = new CommandExecutor(registry);
    const policy = { authorize: () => true, approve: () => true };
    const overwrite = await executor.execute('filesystem:create-file', { path: 'existing.txt', content: 'changed' }, { policy });
    expect(overwrite.ok).toBe(false);
    const tooLarge = await executor.execute('filesystem:create-file', { path: 'new.txt', content: 'ééé' }, { policy });
    expect(tooLarge.ok).toBe(false);
    expect(await readFile(join(root, 'existing.txt'), 'utf8')).toBe('original');
  });
});
