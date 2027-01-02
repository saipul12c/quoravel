import { describe, expect, it } from 'vitest';
import { flagBool, flagString, parseArgs } from './args.js';

describe('parseArgs', () => {
  it('parses commands, positionals and flags', () => {
    const args = parseArgs(['new', 'my-app', 'extra', '--install', '--port', '3000', '--tag=beta']);
    expect(args.command).toBe('new');
    expect(args.positionals).toEqual(['my-app', 'extra']);
    expect(args.flags).toEqual({ install: true, port: '3000', tag: 'beta' });
  });

  it('supports short flags and the -- separator', () => {
    const args = parseArgs(['-v', '--', '--literal']);
    expect(args.flags.v).toBe(true);
    expect(args.command).toBe('--literal');
    expect(args.positionals).toEqual([]);
  });

  it('reads typed flag helpers', () => {
    const args = parseArgs(['dev', '--port', '4000', '--open']);
    expect(flagString(args, 'port')).toBe('4000');
    expect(flagString(args, 'missing')).toBeUndefined();
    expect(flagBool(args, 'open')).toBe(true);
    expect(flagBool(args, 'missing')).toBe(false);
  });
});


describe('parseArgs defensive boundaries', () => {
  it('rejects non-array and non-string argv values', () => {
    expect(() => parseArgs(null as never)).toThrow(TypeError);
    expect(() => parseArgs(['new', 42] as never)).toThrow(TypeError);
  });

  it.each(['--=value', '--Bad', '--bad_name', '--bad.name', '--__proto__', '--constructor', '--prototype'])(
    'rejects unsafe or malformed long flag token %s', (flag) => {
      expect(() => parseArgs(['command', flag])).toThrow(TypeError);
    },
  );

  it.each(['-abc', '-1', '-_'])('rejects malformed short flag token %s', (flag) => {
    expect(() => parseArgs(['command', flag])).toThrow(TypeError);
  });

  it('does not allow prototype mutation through user-controlled flag names', () => {
    const args = parseArgs(['command', '--safe=value']);
    expect(Object.getPrototypeOf(args.flags)).toBeNull();
    expect(Object.prototype).not.toHaveProperty('safe');
  });

  it('preserves negative values after an equals sign and values after separator', () => {
    const args = parseArgs(['dev', '--port=-1', '--', '--literal']);
    expect(args.flags.port).toBe('-1');
    expect(args.positionals).toEqual(['--literal']);
  });

  it('rejects empty long flag values only when the key itself is invalid', () => {
    expect(parseArgs(['command', '--label=']).flags.label).toBe('');
  });
});


describe('parseArgs repeat and option edge cases', () => {
  it('uses last value for repeated long flags deterministically', () => {
    const args = parseArgs(['command', '--mode=read', '--mode', 'write']);
    expect(args.flags.mode).toBe('write');
  });
  it('keeps a flag before the command as a flag and identifies first positional as command', () => {
    const args = parseArgs(['--verbose', 'command', 'target']);
    expect(args.command).toBe('command');
    expect(args.positionals).toEqual(['target']);
    expect(args.flags.verbose).toBe(true);
  });
  it('does not consume another flag as a missing flag value', () => {
    const args = parseArgs(['command', '--output', '--verbose']);
    expect(args.flags.output).toBe(true);
    expect(args.flags.verbose).toBe(true);
  });
  it('rejects reserved property-like flag names', () => {
    for (const key of ['__proto__', 'constructor', 'prototype']) expect(() => parseArgs(['command', '--' + key])).toThrow(TypeError);
  });
  it('does not mutate the caller argv array', () => {
    const argv = ['command', '--count', '3'];
    const snapshot = [...argv];
    parseArgs(argv);
    expect(argv).toEqual(snapshot);
  });
});
