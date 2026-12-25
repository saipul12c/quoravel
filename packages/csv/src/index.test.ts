import { describe, expect, it } from 'vitest';
import { parseCsv, parseCsvRecords, stringifyCsv, stringifyCsvRecords } from './index.js';

describe('CSV parser and serializer', () => {
  it('handles BOM, quoted separators, escaped quotes, CRLF, and multiline values', () => {
    expect(parseCsv('\uFEFFname,description\r\nAda,"hello, world"\r\nLin,"line 1\nline 2"\r\nQ,"say ""hi"""')).toEqual([
      ['name', 'description'],
      ['Ada', 'hello, world'],
      ['Lin', 'line 1\nline 2'],
      ['Q', 'say "hi"'],
    ]);
  });

  it('round-trips records with a custom single-character delimiter', () => {
    const records = [{ name: 'Ada', note: 'a;b' }, { name: 'Lin', note: 'plain' }];
    const csv = stringifyCsvRecords(records, undefined, { delimiter: ';' });
    expect(parseCsvRecords(csv, { delimiter: ';' })).toEqual(records);
    expect(stringifyCsv([['a', 'b'], ['1', '2']])).toBe('a,b\n1,2');
  });

  it('rejects unsupported multi-character and quote delimiters', () => {
    expect(() => parseCsv('a||b', { delimiter: '||' })).toThrow();
    expect(() => stringifyCsv([['a', 'b']], { delimiter: '"' })).toThrow();
  });
});
