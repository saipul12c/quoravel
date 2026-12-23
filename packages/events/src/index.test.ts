import { describe, expect, it } from 'vitest';
import { createEvents, matchesEvent } from './index.js';

describe('matchesEvent', () => {
  it('mencocokkan wildcard satu segmen dan sisa segmen', () => {
    expect(matchesEvent('user.*', 'user.created')).toBe(true);
    expect(matchesEvent('user.*', 'user.profile.updated')).toBe(false);
    expect(matchesEvent('user.**', 'user.profile.updated')).toBe(true);
    expect(matchesEvent('*', 'anything.here')).toBe(true);
    expect(matchesEvent('user.created', 'user.created')).toBe(true);
  });
});

describe('EventDispatcher', () => {
  it('menjalankan listener sesuai prioritas lalu urutan pendaftaran', async () => {
    const events = createEvents();
    const calls: string[] = [];

    events.on('demo', () => {
      calls.push('biasa');
    });
    events.on('demo', () => {
      calls.push('prioritas');
    }, { priority: 1 });

    await events.emit('demo', null);
    expect(calls).toEqual(['prioritas', 'biasa']);
  });

  it('menghapus listener once setelah dijalankan sekali', async () => {
    const events = createEvents();
    let count = 0;

    events.once('demo', () => {
      count++;
    });

    await events.emit('demo', null);
    await events.emit('demo', null);
    expect(count).toBe(1);
  });

  it('mengumpulkan error listener pada emitSafe', async () => {
    const events = createEvents();
    events.on('demo', () => {
      throw new Error('boom');
    });

    const result = await events.emitSafe('demo', null);
    expect(result.handled).toBe(0);
    expect(result.errors).toHaveLength(1);
  });

  it('berhenti menerima event setelah unsubscribe', async () => {
    const events = createEvents();
    let count = 0;

    const subscription = events.on('demo', () => {
      count++;
    });
    subscription.unsubscribe();

    await events.emit('demo', null);
    expect(count).toBe(0);
    expect(subscription.active).toBe(false);
  });
});
