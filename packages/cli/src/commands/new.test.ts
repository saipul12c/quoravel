import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { parseArgs } from '../args.js';
import { newCommand } from './new.js';

let originalCwd = process.cwd();
let temporaryDirectory: string | undefined;

afterEach(async () => {
  process.chdir(originalCwd);
  if (temporaryDirectory) {
    await rm(temporaryDirectory, { recursive: true, force: true });
    temporaryDirectory = undefined;
  }
  vi.restoreAllMocks();
});

describe('quora new', () => {
  it('creates a starter project with safe environment defaults', async () => {
    temporaryDirectory = await mkdtemp(join(tmpdir(), 'quoravel-cli-'));
    originalCwd = process.cwd();
    process.chdir(temporaryDirectory);
    vi.spyOn(console, 'log').mockImplementation(() => undefined);

    const result = await newCommand(parseArgs(['new', 'demo-app']));

    expect(result).toBe(0);
    const project = join(temporaryDirectory, 'demo-app');
    const pkg = JSON.parse(await readFile(join(project, 'package.json'), 'utf8')) as {
      name: string;
      dependencies: Record<string, string>;
    };
    expect(pkg.name).toBe('demo-app');
    expect(Object.values(pkg.dependencies).every((version) => !version.startsWith('workspace:'))).toBe(true);
    expect(Object.values(pkg.dependencies).some((version) => version === '^0.1.0-beta.1')).toBe(true);

    const env = await readFile(join(project, '.env'), 'utf8');
    expect(env).not.toMatch(/^APP_KEY=.+$/m);
    await expect(readFile(join(project, 'database.sqlite'), 'utf8')).rejects.toThrow();
  });

  it('does not overwrite an existing destination', async () => {
    temporaryDirectory = await mkdtemp(join(tmpdir(), 'quoravel-cli-'));
    originalCwd = process.cwd();
    process.chdir(temporaryDirectory);
    await import('node:fs/promises').then(({ mkdir }) => mkdir(join(temporaryDirectory!, 'existing-app')));
    vi.spyOn(console, 'error').mockImplementation(() => undefined);

    const result = await newCommand(parseArgs(['new', 'existing-app']));

    expect(result).toBe(1);
  });

  it('requires a project name', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    expect(await newCommand(parseArgs(['new']))).toBe(1);
  });
});
