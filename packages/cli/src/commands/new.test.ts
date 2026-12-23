import { mkdtemp, readFile, rm, mkdir, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { parseArgs } from '../args.js';
import { newCommand } from './new.js';

let originalCwd = process.cwd();
let temporaryDirectory: string | undefined;
let outsideDirectory: string | undefined;

afterEach(async () => {
  process.chdir(originalCwd);
  if (temporaryDirectory) {
    await rm(temporaryDirectory, { recursive: true, force: true });
    temporaryDirectory = undefined;
  }
  if (outsideDirectory) {
    await rm(outsideDirectory, { recursive: true, force: true });
    outsideDirectory = undefined;
  }
  vi.restoreAllMocks();
});

describe('quora new', () => {
  it('creates a starter project with safe environment defaults and matching package versions', async () => {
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
      devDependencies: Record<string, string>;
    };
    const cliPackage = JSON.parse(await readFile(new URL('../../package.json', import.meta.url), 'utf8')) as { version: string };
    expect(pkg.name).toBe('demo-app');
    const internalVersions = Object.entries({ ...pkg.dependencies, ...pkg.devDependencies })
      .filter(([name]) => name.startsWith('@quoravel/'))
      .map(([, version]) => version);
    expect(internalVersions.length).toBeGreaterThan(0);
    expect(internalVersions.every((version) => version === cliPackage.version)).toBe(true);
    expect(JSON.stringify(pkg)).not.toContain('workspace:');

    const env = await readFile(join(project, '.env'), 'utf8');
    expect(env).not.toMatch(/^APP_KEY=.+$/m);
    await expect(readFile(join(project, 'database.sqlite'), 'utf8')).rejects.toThrow();
  });

  it('rewrites workspace ranges when the destination is not matched by the pnpm workspace globs', async () => {
    temporaryDirectory = await mkdtemp(join(tmpdir(), 'quoravel-cli-workspace-'));
    originalCwd = process.cwd();
    process.chdir(temporaryDirectory);
    await writeFile(join(temporaryDirectory, 'pnpm-workspace.yaml'), "packages:\n  - 'packages/*'\n  - 'starters/*'\n");
    vi.spyOn(console, 'log').mockImplementation(() => undefined);

    const result = await newCommand(parseArgs(['new', 'demo-app']));

    expect(result).toBe(0);
    const pkg = JSON.parse(await readFile(join(temporaryDirectory, 'demo-app', 'package.json'), 'utf8')) as {
      dependencies: Record<string, string>;
      devDependencies: Record<string, string>;
    };
    const cliPackage = JSON.parse(await readFile(new URL('../../package.json', import.meta.url), 'utf8')) as { version: string };
    expect(JSON.stringify(pkg)).not.toContain('workspace:');
    expect(Object.entries({ ...pkg.dependencies, ...pkg.devDependencies })
      .filter(([name]) => name.startsWith('@quoravel/'))
      .every(([, version]) => version === cliPackage.version)).toBe(true);
  });

  it('preserves workspace ranges only when the target matches a configured workspace glob', async () => {
    temporaryDirectory = await mkdtemp(join(tmpdir(), 'quoravel-cli-workspace-match-'));
    originalCwd = process.cwd();
    process.chdir(temporaryDirectory);
    await mkdir(join(temporaryDirectory, 'packages'));
    await writeFile(join(temporaryDirectory, 'pnpm-workspace.yaml'), "packages:\\n  - 'packages/*'\\n  - 'starters/*'\\n");
    vi.spyOn(console, 'log').mockImplementation(() => undefined);

    const result = await newCommand(parseArgs(['new', 'packages/demo-app']));

    expect(result).toBe(0);
    const pkg = JSON.parse(await readFile(join(temporaryDirectory, 'packages', 'demo-app', 'package.json'), 'utf8')) as {
      dependencies: Record<string, string>;
    };
    expect(Object.values(pkg.dependencies).some((version) => version.startsWith('workspace:'))).toBe(true);
  });

  it('does not overwrite an existing destination', async () => {
    temporaryDirectory = await mkdtemp(join(tmpdir(), 'quoravel-cli-'));
    originalCwd = process.cwd();
    process.chdir(temporaryDirectory);
    await mkdir(join(temporaryDirectory, 'existing-app'));
    vi.spyOn(console, 'error').mockImplementation(() => undefined);

    const result = await newCommand(parseArgs(['new', 'existing-app']));

    expect(result).toBe(1);
  });

  it('rejects parent traversal before writing outside the working directory', async () => {
    temporaryDirectory = await mkdtemp(join(tmpdir(), 'quoravel-cli-'));
    originalCwd = process.cwd();
    process.chdir(temporaryDirectory);
    vi.spyOn(console, 'error').mockImplementation(() => undefined);

    expect(await newCommand(parseArgs(['new', '../outside-app']))).toBe(1);
    const outside = join(tmpdir(), `${basename(temporaryDirectory)}-outside-app`);
    await expect(readFile(join(outside, 'package.json'), 'utf8')).rejects.toThrow();
  });

  it.skipIf(process.platform === 'win32')('rejects symlinked parents that escape the working directory', async () => {
    temporaryDirectory = await mkdtemp(join(tmpdir(), 'quoravel-cli-'));
    originalCwd = process.cwd();
    process.chdir(temporaryDirectory);
    const outside = await mkdtemp(join(tmpdir(), 'quoravel-outside-'));
    outsideDirectory = outside;
    await symlink(outside, join(temporaryDirectory, 'linked'), 'dir');
    vi.spyOn(console, 'error').mockImplementation(() => undefined);

    expect(await newCommand(parseArgs(['new', 'linked/escape-app']))).toBe(1);
    await expect(readFile(join(outside, 'escape-app', 'package.json'), 'utf8')).rejects.toThrow();
    await rm(outside, { recursive: true, force: true });
    outsideDirectory = undefined;
  });

  it('requires a project name', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    expect(await newCommand(parseArgs(['new']))).toBe(1);
  });
});
