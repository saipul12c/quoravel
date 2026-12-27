import { describe, expect, it } from 'vitest';
import { createCliCommandRegistry, parseCommandInput } from './ucs.js';
import { helpText } from './index.js';
import { parseArgs } from './args.js';

describe('CLI Universal Command System integration', () => {
  it('registers only executable built-in handlers', () => {
    const registry = createCliCommandRegistry();
    expect(registry.list().map((item) => item.name)).toEqual(['build', 'dev', 'migrate', 'migrate:rollback', 'new']);
    expect(registry.resolve('deploy')).toBeUndefined();
  });
  it('documents command search in CLI help', () => {
    expect(helpText()).toContain('command:search');
  });
  it('parses JSON command input and legacy arguments', () => {
    expect(parseCommandInput(parseArgs(['command:run', 'new', 'demo']))).toEqual({ name: 'demo' });
    expect(parseCommandInput(parseArgs(['command:run', 'dev', '--port', '4000']))).toEqual({ port: 4000 });
    expect(parseCommandInput(parseArgs(['command:run', 'new', '--input', '{"name":"demo"}']))).toEqual({ name: 'demo' });
  });
});
