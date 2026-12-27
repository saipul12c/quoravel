import { describe, expect, it } from 'vitest';
import { Evaluator, contains, exactMatch, tokenSimilarity } from './index.js';
describe('Evaluator', () => {
  it('scores cases and aggregates pass/fail results', async () => {
    const evaluator = new Evaluator([exactMatch, tokenSimilarity, contains]);
    const report = await evaluator.evaluate([{ id: '1', input: 'a', expected: 'hello world' }, { id: '2', input: 'b', expected: 'no' }],
      async (input) => input === 'a' ? 'hello world' : 'different', { threshold: 0.5 });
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
});