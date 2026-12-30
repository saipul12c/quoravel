import { describe, expect, it, vi } from 'vitest';
import { createCliCommandRegistry, parseCommandInput, searchCliCommands } from './ucs.js';
import { helpText, runCli } from './index.js';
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
  it('exposes dynamic command names for shell completion', async () => {
    const output = vi.spyOn(console, 'log').mockImplementation(() => undefined);
    try {
      expect(await runCli(['command:list', '--names'])).toBe(0);
      const names = String(output.mock.calls[0]?.[0]).split('\\n');
      expect(names).toContain('new');
      expect(names).toContain('completion');
      expect(names).toContain('command:run');
    } finally { output.mockRestore(); }
  });
  it('prints a completion script through the CLI', async () => {
    const output = vi.spyOn(console, 'log').mockImplementation(() => undefined);
    try {
      expect(await runCli(['completion', 'bash'])).toBe(0);
      expect(String(output.mock.calls[0]?.[0])).toContain('complete -F _quora_complete quora');
    } finally { output.mockRestore(); }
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


describe('CLI diagnostics and validation errors', () => {
  it('documents and runs command:doctor with a machine-readable health report', async () => {
    expect(helpText()).toContain('command:doctor');
    const output = vi.spyOn(console, 'log').mockImplementation(() => undefined);
    try {
      expect(await runCli(['command:doctor', '--json'])).toBe(0);
      const report = JSON.parse(String(output.mock.calls[0]?.[0]));
      expect(report.ok).toBe(true);
      expect(report.registry.commandCount).toBe(5);
      expect(report.registry.domainCount).toBeGreaterThan(0);
      expect(report.diagnostics).toEqual([]);
      expect(report.note).toContain('tidak menguji kredensial');
    } finally { output.mockRestore(); }
  });

  it('returns a readable validation error instead of throwing for invalid input', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    try {
      expect(await runCli(['command:validate', 'new', '--input', '{}'])).toBe(1);
      expect(error).toHaveBeenCalledWith(expect.stringContaining('Input command tidak valid'));
    } finally { error.mockRestore(); }
  });

  it('supports JSON validation failures for automation callers', async () => {
    const output = vi.spyOn(console, 'log').mockImplementation(() => undefined);
    try {
      expect(await runCli(['command:validate', 'new', '--input', '{}', '--json'])).toBe(1);
      const result = JSON.parse(String(output.mock.calls[0]?.[0]));
      expect(result.valid).toBe(false);
      expect(result.command).toBe('new');
      expect(result.error).toContain('wajib diisi');
    } finally { output.mockRestore(); }
  });
});
