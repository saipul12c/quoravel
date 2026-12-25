import { describe, expect, it, vi } from 'vitest';
import { Evaluator, contains, exactMatch, tokenSimilarity } from './index.js';

describe('Evaluator', () => {
  it('scores cases and aggregates pass/fail results', async () => {
    const evaluator = new Evaluator([exactMatch, tokenSimilarity, contains]);
    const report = await evaluator.evaluate([
      { id: '1', input: 'a', expected: 'hello world' },
      { id: '2', input: 'b', expected: 'no' },
    ], async (input) => input === 'a' ? 'hello world' : 'different', { threshold: 0.5 });
    expect(report).toMatchObject({ total: 2, passed: 1, failed: 1 });
    expect(report.results[0]?.scores['exact-match']).toBe(1);
    expect(report.averageScore).toBeGreaterThan(0);
  });

  it('captures runner errors and rejects unknown metrics', async () => {
    const evaluator = new Evaluator();
    const report = await evaluator.evaluate([{ id: 'bad', input: 'x', expected: 'x' }], () => { throw new Error('offline'); });
    expect(report.results[0]).toMatchObject({ error: 'offline', averageScore: 0 });
    await expect(evaluator.evaluate([], async () => '', { metrics: ['unknown'] })).rejects.toThrow('tidak terdaftar');
  });

  it('validates datasets, thresholds, concurrency, and metric scores', async () => {
    const evaluator = new Evaluator([{ name: 'invalid-score', score: () => 2 }]);
    await expect(evaluator.evaluate([{ id: 'x', input: 'x', expected: 'x' }], async () => 'x'))
      .resolves.toMatchObject({ failed: 1, results: [{ error: expect.stringContaining('0..1') }] });
    await expect(evaluator.evaluate([
      { id: 'same', input: 'a', expected: 'a' }, { id: 'same', input: 'b', expected: 'b' },
    ], async () => '')).rejects.toThrow('duplikat');
    await expect(evaluator.evaluate([], async () => '', { threshold: 2 })).rejects.toThrow('0..1');
    await expect(evaluator.evaluate([], async () => '', { concurrency: 0 })).rejects.toThrow('positif');
  });

  it('runs cases with bounded concurrency while preserving report order', async () => {
    let active = 0;
    let peak = 0;
    const runner = vi.fn(async (input: string) => {
      active += 1;
      peak = Math.max(peak, active);
      await new Promise((resolve) => setTimeout(resolve, 5));
      active -= 1;
      return input;
    });
    const report = await new Evaluator([exactMatch]).evaluate([
      { id: 'first', input: '1', expected: '1' },
      { id: 'second', input: '2', expected: '2' },
      { id: 'third', input: '3', expected: '3' },
    ], runner, { concurrency: 2 });
    expect(peak).toBe(2);
    expect(report.results.map((result) => result.caseId)).toEqual(['first', 'second', 'third']);
    expect(report.passed).toBe(3);
  });

  it('retries runner failures and reports attempt count', async () => {
    let calls = 0;
    const report = await new Evaluator([exactMatch]).evaluate(
      [{ id: 'retry', input: 'x', expected: 'ok' }],
      () => { calls += 1; if (calls < 3) throw new Error('temporary'); return 'ok'; },
      { retries: 2 },
    );
    expect(report.results[0]?.attempts).toBe(3);
    expect(report.passed).toBe(1);
  });

  it('enforces timeout and propagates cancellation signal', async () => {
    const timeout = await new Evaluator().evaluate(
      [{ id: 'slow', input: 'x', expected: 'x' }],
      (_input, context) => new Promise<string>((resolve) => {
        context!.signal.addEventListener('abort', () => resolve('late'), { once: true });
      }),
      { timeoutMs: 5 },
    );
    expect(timeout.results[0]?.error).toContain('timeout');

    const controller = new AbortController();
    const runner = vi.fn((_input: string, context?: { signal: AbortSignal }) => new Promise<string>((resolve) => {
      context!.signal.addEventListener('abort', () => resolve('ignored'), { once: true });
      controller.abort();
    }));
    const cancelled = await new Evaluator().evaluate(
      [{ id: 'cancel', input: 'x', expected: 'x' }, { id: 'pending', input: 'y', expected: 'y' }],
      runner,
      { signal: controller.signal },
    );
    expect(cancelled.cancelled).toBe(true);
    expect(cancelled.results.some((result) => result.cancelled)).toBe(true);
  });
});
