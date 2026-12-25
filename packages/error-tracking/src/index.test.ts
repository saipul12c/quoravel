import { describe, expect, it } from 'vitest';
import { ErrorTracker, fingerprintError, toError } from './index.js';

describe('ErrorTracker', () => {
  it('groups repeated captures and returns isolated snapshots', () => {
    let now = 1;
    const tracker = new ErrorTracker({ now: () => now++, capacity: 2 });
    const error = new Error('boom');
    const first = tracker.capture(error, { requestId: 'a' });
    const second = tracker.capture(error, { requestId: 'b' });
    expect(second.fingerprint).toBe(first.fingerprint);
    expect(second.occurrences).toBe(2);
    second.context.requestId = 'mutated';
    expect(tracker.get(first.fingerprint)?.context.requestId).toBe('b');
  });
  it('normalizes unknown values and evicts oldest fingerprints', () => {
    expect(toError('failure').message).toBe('failure');
    expect(fingerprintError({ x: 1 })).toContain('Error:');
    const tracker = new ErrorTracker({ capacity: 1 });
    tracker.capture(new Error('one'));
    tracker.capture(new Error('two'));
    expect(tracker.list()).toHaveLength(1);
    expect(tracker.list()[0]?.message).toBe('two');
  });
});
