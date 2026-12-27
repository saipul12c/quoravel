import { describe, expect, it } from 'vitest';
import { createCliCommandRegistry, parseCommandInput, searchCliCommands } from './ucs.js';
import { helpText } from './index.js';
import { parseArgs } from './args.js';

describe('CLI Universal Command System integration', () => {
  it('registers only executable built-in handlers', () => {
    const registry = createCliCommandRegistry();
    expect(registry.list().map((item) => item.name)).toEqual(['build', 'dev', 'migrate', 'migrate:rollback', 'new']);
    expect(registry.resolve('deploy')).toBeUndefined();
  });
  it('searches only registered commands by name, domain and description', () => {
    const registry = createCliCommandRegistry();
    expect(searchCliCommands(registry, 'database').map((item) => item.name)).toContain('migrate');
    expect(searchCliCommands(registry, 'rollback')[0]?.name).toBe('migrate:rollback');
    expect(searchCliCommands(registry, 'deploy')).toEqual([]);
    expect(searchCliCommands(registry, '   ')).toEqual([]);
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
