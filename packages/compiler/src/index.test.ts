import { describe, expect, it } from 'vitest';
import { tokenize, compile, evaluate } from './index.js';

describe('expression compiler', () => {
  it('tokenizes expressions and respects operator precedence', () => {
    const tokens = tokenize('2 + value * 3');
    expect(tokens[0]).toMatchObject({ kind: 'number', value: '2' });
    const result = compile('2 + value * 3');
    expect(result.diagnostics).toEqual([]);
    expect(result.ast).not.toBeNull();
    expect(evaluate(result.ast!, { value: 4 })).toBe(14);
  });
  it('returns diagnostics for malformed expressions', () => {
    expect(compile('2 +').ast).toBeNull();
    expect(compile('(2 * 3').diagnostics.length).toBeGreaterThan(0);
  });
});
