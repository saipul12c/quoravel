import { describe, expect, it } from 'vitest';
import { DebugChannel } from './index.js';

describe('DebugChannel', () => {
  it('filters levels and keeps only the newest records', () => {
    let now = 100;
    const log = new DebugChannel('app', { now: () => now++, level: 'info', limit: 2 });
    log.debug('hidden').info('started').warn('slow').error('failed');
    expect(log.records().map((record) => record.message)).toEqual(['slow', 'failed']);
    expect(log.filter('error')).toHaveLength(1);
    expect(log.dump()).toContain('failed');
  });
  it('tracks timers and child channel names', () => {
    let now = 0;
    const log = new DebugChannel('app', { now: () => now++ });
    expect(log.timeEnd('missing')).toBeUndefined();
    log.time('db');
    now = 25;
    expect(log.timeEnd('db')).toBe(24);
    expect(log.child('http').name).toBe('app:http');
    log.clear();
    expect(log.records()).toHaveLength(0);
  });
});
