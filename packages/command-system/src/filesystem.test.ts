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
