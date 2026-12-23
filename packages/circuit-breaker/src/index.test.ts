import { describe, expect, it } from 'vitest';
import { CircuitBreaker, CircuitOpenError } from './index.js';

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}

describe('CircuitBreaker half-open probes', () => {
  it('allows only one concurrent probe by default', async () => {
    let now = 0;
    const breaker = new CircuitBreaker({ failureThreshold: 1, resetTimeout: 10, now: () => now });
    await expect(breaker.execute(async () => { throw new Error('offline'); })).rejects.toThrow('offline');
    now = 10;

    const gate = deferred<string>();
    const probe = breaker.execute(() => gate.promise);
    await expect(breaker.execute(async () => 'unexpected')).rejects.toBeInstanceOf(CircuitOpenError);
    gate.resolve('healthy');
    await expect(probe).resolves.toBe('healthy');
    expect(breaker.currentState).toBe('half-open');
  });

  it('supports a configured probe cap and closes after the success threshold', async () => {
    let now = 0;
    const breaker = new CircuitBreaker({
      failureThreshold: 1, successThreshold: 2, halfOpenMaxProbes: 2, resetTimeout: 10, now: () => now,
    });
    await expect(breaker.execute(async () => { throw new Error('offline'); })).rejects.toThrow('offline');
    now = 10;

    const first = deferred<string>();
    const second = deferred<string>();
    const one = breaker.execute(() => first.promise);
    const two = breaker.execute(() => second.promise);
    await expect(breaker.execute(async () => 'third')).rejects.toBeInstanceOf(CircuitOpenError);
    first.resolve('one');
    second.resolve('two');
    await Promise.all([one, two]);
    expect(breaker.currentState).toBe('closed');
  });

  it('validates probe limits', () => {
    expect(() => new CircuitBreaker({ halfOpenMaxProbes: 0 })).toThrow(RangeError);
  });
});
