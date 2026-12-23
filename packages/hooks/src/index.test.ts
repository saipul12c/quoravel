import { describe, expect, it } from 'vitest';
import { createHooks } from './index.js';

describe('HookRegistry', () => {
  it('menjalankan filter berurutan sesuai prioritas', async () => {
    const hooks = createHooks();

    hooks.addFilter('harga', (value: number) => value + 10, { priority: 10 });
    hooks.addFilter('harga', (value: number) => value * 2, { priority: 20 });

    expect(await hooks.applyFilters('harga', 5)).toBe(30);
  });

  it('mendukung unhook', async () => {
    const hooks = createHooks();
    let calls = 0;

    const unhook = hooks.addAction('boot', () => {
      calls++;
    });

    await hooks.runAction('boot');
    unhook();
    await hooks.runAction('boot');

    expect(calls).toBe(1);
  });

  it('menjalankan hook once tepat satu kali', async () => {
    const hooks = createHooks();
    let calls = 0;

    hooks.addAction('boot', () => {
      calls++;
    }, { once: true });

    await hooks.runAction('boot');
    await hooks.runAction('boot');

    expect(calls).toBe(1);
  });

  it('melaporkan jumlah listener per nama', () => {
    const hooks = createHooks();
    hooks.addAction('a', () => {});
    hooks.addFilter('a', (value: number) => value);

    expect(hooks.has('a')).toBe(true);
    expect(hooks.listenerCount('a')).toBe(2);
    expect(hooks.hasAction('a')).toBe(true);
    expect(hooks.hasFilter('a')).toBe(true);
  });
});
