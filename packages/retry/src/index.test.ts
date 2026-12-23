import { describe, expect, it } from 'vitest';
import { computeDelay, retry } from './index.js';

describe('retry policy', () => {
  it('computes capped deterministic exponential backoff', () => {
    expect(computeDelay(1, { baseDelay: 100, factor: 2, maxDelay: 500, jitter: false })).toBe(100);
    expect(computeDelay(3, { baseDelay: 100, factor: 2, maxDelay: 500, jitter: false })).toBe(400);
    expect(computeDelay(5, { baseDelay: 100, factor: 2, maxDelay: 500, jitter: false })).toBe(500);
  });

  it('retries failures with injected sleep and reports retry callbacks', async () => {
    let calls = 0;
    const delays: number[] = [];
    const result = await retry(async () => {
      calls += 1;
      if (calls < 3) throw new Error('temporary');
      return 'ok';
    }, {
      attempts: 3,
      baseDelay: 10,
      jitter: false,
      sleep: async (ms) => { delays.push(ms); },
    });
    expect(result).toBe('ok');
    expect(calls).toBe(3);
    expect(delays).toEqual([10, 20]);
  });

  it('stops when policy rejects a retry and validates options', async () => {
    let calls = 0;
    await expect(retry(async () => {
      calls += 1;
      throw new Error('permanent');
    }, { attempts: 4, shouldRetry: () => false })).rejects.toThrow('permanent');
    expect(calls).toBe(1);
    expect(() => computeDelay(0)).toThrow();
    await expect(retry(async () => 'ok', { attempts: 1.5 })).rejects.toThrow();
    await expect(retry(async () => { throw new Error('x'); }, {
      shouldRetry: () => -1,
      sleep: async () => {},
    })).rejects.toThrow('Delay retry');
  });
});
