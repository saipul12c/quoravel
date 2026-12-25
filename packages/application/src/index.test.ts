import { describe, expect, it, vi } from 'vitest';
import { Application, createApplication } from './index.js';

describe('Application lifecycle', () => {
  it('runs bootstrap tasks by priority and notifies listeners', async () => {
    const app = createApplication('web');
    const calls: string[] = [];
    const listener = vi.fn();
    app.on('booted', listener);
    app.task({ name: 'late', priority: 20, run: () => { calls.push('late'); } });
    app.task({ name: 'early', priority: 1, run: () => { calls.push('early'); } });
    await app.boot();
    expect(calls).toEqual(['early', 'late']);
    expect(app.state).toBe('booted');
    expect(listener).toHaveBeenCalledOnce();
    await app.stop();
    expect(app.state).toBe('stopped');
  });
  it('stops after bootstrap failure and rejects invalid names', async () => {
    const app = new Application('ok').task({ name: 'bad', run: () => { throw new Error('boom'); } });
    await expect(app.boot()).rejects.toThrow('boom');
    expect(app.state).toBe('stopped');
    expect(() => new Application(' ')).toThrow();
  });
});
