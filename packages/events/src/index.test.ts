import { describe, expect, it, vi } from 'vitest';
import { createEvents, matchesEvent } from './index.js';

describe('matchesEvent', () => {
  it('mencocokkan wildcard satu segmen dan sisa segmen', () => {
    expect(matchesEvent('user.*', 'user.created')).toBe(true);
    expect(matchesEvent('user.*', 'user.profile.updated')).toBe(false);
    expect(matchesEvent('user.**', 'user.profile.updated')).toBe(true);
    expect(matchesEvent('*', 'anything.here')).toBe(true);
    expect(matchesEvent('user.created', 'user.created')).toBe(true);
  });

  it('matches recursive wildcard segments without ignoring later pattern segments', () => {
    expect(matchesEvent('user.**.updated', 'user.profile.updated')).toBe(true);
    expect(matchesEvent('user.**.updated', 'user.profile.created')).toBe(false);
    expect(matchesEvent('user.**.updated', 'user.updated')).toBe(true);
    expect(matchesEvent('user.**', 'user')).toBe(true);
    expect(matchesEvent('user..created', 'user.created')).toBe(false);
  });
});

describe('EventDispatcher', () => {
  it('menjalankan listener sesuai prioritas lalu urutan pendaftaran', async () => {
    const events = createEvents();
    const calls: string[] = [];
    events.on('demo', () => { calls.push('biasa'); });
    events.on('demo', () => { calls.push('prioritas'); }, { priority: 1 });
    await events.emit('demo', null);
    expect(calls).toEqual(['prioritas', 'biasa']);
  });

  it('menghapus listener once setelah dijalankan sekali', async () => {
    const events = createEvents();
    let count = 0;
    events.once('demo', () => { count++; });
    await events.emit('demo', null);
    await events.emit('demo', null);
    expect(count).toBe(1);
  });

  it('mengumpulkan error listener pada emitSafe', async () => {
    const events = createEvents();
    events.on('demo', () => { throw new Error('boom'); });
    const result = await events.emitSafe('demo', null);
    expect(result.handled).toBe(0);
    expect(result.errors).toHaveLength(1);
  });

  it('berhenti menerima event setelah unsubscribe', async () => {
    const events = createEvents();
    let count = 0;
    const subscription = events.on('demo', () => { count++; });
    subscription.unsubscribe();
    await events.emit('demo', null);
    expect(count).toBe(0);
    expect(subscription.active).toBe(false);
  });

  it('rejects invalid event names, patterns, and listener options', async () => {
    const events = createEvents();
    expect(() => events.on('user..created', vi.fn())).toThrow('pola event');
    expect(() => events.on([], vi.fn())).toThrow('Minimal');
    expect(() => events.on('user.created', vi.fn(), { priority: Number.NaN })).toThrow('Priority');
    expect(() => events.on('user.created', null as never)).toThrow('Listener');
    await expect(events.emit('user.*', {})).rejects.toThrow('wildcard');
  });

  it('retains deterministic priority and registration ordering', async () => {
    const events = createEvents();
    const order: number[] = [];
    events.on('user.created', () => { order.push(2); }, { priority: 2 });
    events.on('user.created', () => { order.push(1); }, { priority: 1 });
    events.on('user.created', () => { order.push(3); }, { priority: 2 });
    await events.emit('user.created', {});
    expect(order).toEqual([1, 2, 3]);
  });
});
