import { describe, expect, it } from 'vitest';
import { defineAction } from './action.js';
import { actionHash, createActionManifest, toClientManifest } from './manifest.js';
import { v } from './schema.js';

describe('action manifest', () => {
  it('computes stable 16-char hashes from name + file', () => {
    expect(actionHash('ping', 'a.ts')).toBe(actionHash('ping', 'a.ts'));
    expect(actionHash('ping', 'a.ts')).not.toBe(actionHash('ping', 'b.ts'));
    expect(actionHash('ping', 'a.ts')).toMatch(/^[0-9a-f]{16}$/);
  });

  it('indexes actions by name and hash', () => {
    const ping = defineAction({ name: 'ping', file: 'a.ts', handler: () => 'pong' });
    const pong = defineAction({ name: 'pong', file: 'b.ts', handler: () => 'ping' });
    const manifest = createActionManifest([ping, pong]);

    expect(manifest.byName.get('ping')).toBe(ping);
    expect(manifest.byHash.get(actionHash('ping', 'a.ts'))).toBe(ping);
    expect(manifest.list).toHaveLength(2);
  });

  it('rejects hash collisions', () => {
    const first = defineAction({ name: 'same', file: 'f.ts', handler: () => 1 });
    const second = defineAction({ name: 'same', file: 'f.ts', handler: () => 2 });
    expect(() => createActionManifest([first, second])).toThrow(/bentrok/);
  });

  it('rejects duplicate action names', () => {
    const first = defineAction({ name: 'same', file: 'a.ts', handler: () => 1 });
    const second = defineAction({ name: 'same', file: 'b.ts', handler: () => 2 });
    expect(() => createActionManifest([first, second])).toThrow(/bentrok/);
  });

  it('keeps special action names as own manifest properties', () => {
    const action = defineAction({ name: '__proto__', file: 'special.ts', handler: () => true });
    const client = toClientManifest(createActionManifest([action]));
    expect(Object.getPrototypeOf(client)).toBeNull();
    expect(client['__proto__']?.hash).toBe(actionHash('__proto__', 'special.ts'));
  });

  it('builds a client manifest with input schemas', () => {
    const action = defineAction({
      name: 'rename',
      file: 'todo.ts',
      input: v.object({ id: v.number(), title: v.string() }),
      handler: () => true,
    });
    const client = toClientManifest(createActionManifest([action]));

    expect(client.rename?.hash).toBe(actionHash('rename', 'todo.ts'));
    expect(client.rename?.input).toBeDefined();
    expect(client.rename?.input?.parse({ id: 1, title: 'x' }).ok).toBe(true);
  });
});
