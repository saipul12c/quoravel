import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { sha256 } from './sha256.js';

describe('sha256', () => {
  it('matches known vectors', () => {
    expect(sha256('')).toBe('e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
    expect(sha256('abc')).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
    expect(sha256('The quick brown fox jumps over the lazy dog')).toBe(
      'd7a8fbb307d7809469ca9abcb0082e4f8d5651e46d3cdb762d02d0bf37c9e592',
    );
  });

  it('matches node:crypto for varied inputs', () => {
    const samples = ['a', 'quoravel', 'x'.repeat(1000), 'üñíçødé 🚀', 'line\nbreaks\ttabs'];
    for (const sample of samples) {
      expect(sha256(sample)).toBe(createHash('sha256').update(sample).digest('hex'));
    }
  });
});
