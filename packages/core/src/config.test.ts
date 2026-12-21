import { describe, expect, it } from 'vitest';
import { ConfigRepository } from './config.js';
import { envBool, envInt, parseEnv } from './env.js';

describe('ConfigRepository', () => {
  it('reads nested keys with dot notation', () => {
    const config = new ConfigRepository({ app: { name: 'Quoravel', debug: false } });
    expect(config.get('app.name')).toBe('Quoravel');
    expect(config.get('app.debug')).toBe(false);
    expect(config.get('app.missing', 'fallback')).toBe('fallback');
  });

  it('writes nested keys creating intermediate objects', () => {
    const config = new ConfigRepository();
    config.set('database.connections.sqlite.url', 'file.db');
    expect(config.get('database.connections.sqlite.url')).toBe('file.db');
    expect(config.has('database.connections')).toBe(true);
    expect(config.has('database.other')).toBe(false);
  });

  it('returns all items and merges', () => {
    const config = new ConfigRepository({ a: 1 });
    config.merge({ b: 2 });
    expect(config.all()).toEqual({ a: 1, b: 2 });
  });
});

describe('env parsing', () => {
  it('parses quoted values, comments and export prefixes', () => {
    const parsed = parseEnv(`
# komentar
APP_NAME=Quoravel
export APP_ENV=development
QUOTED="hello world"
SINGLE='literal # not comment'
INLINE=value # komentar inline
EMPTY=
MULTILINE="baris1\\nbaris2"
`);
    expect(parsed).toEqual({
      APP_NAME: 'Quoravel',
      APP_ENV: 'development',
      QUOTED: 'hello world',
      SINGLE: 'literal # not comment',
      INLINE: 'value',
      EMPTY: '',
      MULTILINE: 'baris1\nbaris2',
    });
  });

  it('reads booleans and integers from process.env', () => {
    process.env.QUORAVEL_TEST_BOOL = 'yes';
    process.env.QUORAVEL_TEST_INT = '42';
    expect(envBool('QUORAVEL_TEST_BOOL')).toBe(true);
    expect(envInt('QUORAVEL_TEST_INT')).toBe(42);
    expect(envInt('QUORAVEL_TEST_MISSING', 7)).toBe(7);
    delete process.env.QUORAVEL_TEST_BOOL;
    delete process.env.QUORAVEL_TEST_INT;
  });
});
