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
