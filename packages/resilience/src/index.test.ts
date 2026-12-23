import { describe, expect, it } from 'vitest';
import { CircuitBreaker, CircuitOpenError } from './index.js';

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((res) => { resolve = res; });
  return { promise, resolve };
}

describe('resilience CircuitBreaker half-open probes', () => {
  it('rejects concurrent half-open calls after reserving the default single probe', async () => {
    let now = 0;
    const breaker = new CircuitBreaker({ failureThreshold: 1, resetTimeoutMs: 10, now: () => now });
    await expect(breaker.execute(async () => { throw new Error('offline'); })).rejects.toThrow('offline');
    now = 10;

    const gate = deferred<string>();
    const probe = breaker.execute(() => gate.promise);
    await expect(breaker.execute(async () => 'unexpected')).rejects.toBeInstanceOf(CircuitOpenError);
    gate.resolve('healthy');
    await expect(probe).resolves.toBe('healthy');
    expect(breaker.state()).toBe('closed');
  });

  it('uses the configured concurrent probe cap', async () => {
    let now = 0;
    const breaker = new CircuitBreaker({ failureThreshold: 1, halfOpenMaxProbes: 2, resetTimeoutMs: 10, now: () => now });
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
    expect(breaker.state()).toBe('closed');
  });
});
