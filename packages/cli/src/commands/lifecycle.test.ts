import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { parseArgs } from '../args.js';
import { addCommand } from './add.js';
import { updateCommand } from './update.js';
import { doctorCommand } from './doctor.js';
import { inspectCommand } from './inspect.js';
import { removeCommand } from './remove.js';
import { listComponentsCommand } from './list.js';

let originalCwd = process.cwd();
const roots: string[] = [];
async function tempProject() {
  const root = await mkdtemp(join(tmpdir(), 'quora-lifecycle-cli-'));
  roots.push(root);
  originalCwd = process.cwd();
  process.chdir(root);
  return root;
}
async function component(root: string, id: string, options: {
  readonly requires?: Array<{ id: string; range?: string; optional?: boolean }>;
  readonly conflicts?: Array<{ id?: string; capability?: string; reason?: string }>;
  readonly target?: string;
  readonly engines?: { node?: string; quoravel?: string };
  readonly version?: string;
  readonly provides?: string[];
} = {}) {
  const directory = join(root, id);
  await mkdir(join(directory, 'src'), { recursive: true });
  await writeFile(join(directory, 'src', 'widget.ts'), 'export const widget = 1;');
  await writeFile(join(directory, 'quoravel.component.json'), JSON.stringify({
    manifest: { id, name: id, version: options.version ?? '1.0.0', kind: 'module', requires: options.requires ?? [], conflicts: options.conflicts ?? [], engines: options.engines, ...(options.provides !== undefined ? { provides: options.provides } : {}) },
    files: [{ source: 'src/widget.ts', path: options.target ?? 'src/widget.ts' }],
  }));
  return directory;
}
afterEach(async () => {
  process.chdir(originalCwd);
  vi.restoreAllMocks();
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })));
});

describe('quora component lifecycle commands', () => {
  it('installs a local component from a validated descriptor without invoking a package manager', async () => {
    const root = await tempProject();
    await component(root, 'sample');
    vi.spyOn(console, 'log').mockImplementation(() => undefined);
    expect(await addCommand(parseArgs(['add', 'sample']))).toBe(0);
    expect(await readFile(join(root, 'src/widget.ts'), 'utf8')).toBe('export const widget = 1;');
    const registry = JSON.parse(await readFile(join(root, '.quoravel/components.json'), 'utf8')) as { components: Array<{ id: string }> };
    expect(registry.components.map((item) => item.id)).toEqual(['sample']);
  });

  it('rejects required dependencies that are not installed before writing files', async () => {
    const root = await tempProject();
    await component(root, 'needs-auth', { requires: [{ id: 'auth', range: '^1.0.0' }] });
    vi.spyOn(console, 'log').mockImplementation(() => undefined);
    await expect(addCommand(parseArgs(['add', 'needs-auth']))).rejects.toThrow('belum terpasang');
    await expect(readFile(join(root, 'src/widget.ts'), 'utf8')).rejects.toThrow();
  });

  it('updates an installed component from a new descriptor version', async () => {
    const root = await tempProject();
    const directory = await component(root, 'updatable', { provides: ['storage.driver'] });
    vi.spyOn(console, 'log').mockImplementation(() => undefined);
    expect(await addCommand(parseArgs(['add', 'updatable']))).toBe(0);
    await writeFile(join(directory, 'src/widget.ts'), 'export const widget = 2;');
    const descriptorPath = join(directory, 'quoravel.component.json');
    const descriptor = JSON.parse(await readFile(descriptorPath, 'utf8')) as { manifest: { version: string; provides?: string[] } };
    descriptor.manifest.version = '2.0.0';
    delete descriptor.manifest.provides;
    await writeFile(descriptorPath, JSON.stringify(descriptor));
    expect(await updateCommand(parseArgs(['update', 'updatable']))).toBe(0);
    expect(await readFile(join(root, 'src/widget.ts'), 'utf8')).toBe('export const widget = 2;');
    const registry = JSON.parse(await readFile(join(root, '.quoravel/components.json'), 'utf8')) as { components: Array<{ id: string; version: string; provides?: string[] }> };
    expect(registry.components).toEqual([{ id: 'updatable', version: '2.0.0', provides: ['storage.driver'] }]);
  });

  it('allows an explicit empty capability list to clear previously provided capabilities', async () => {
    const root = await tempProject();
    const directory = await component(root, 'clear-capabilities', { provides: ['storage.driver'] });
    vi.spyOn(console, 'log').mockImplementation(() => undefined);
    expect(await addCommand(parseArgs(['add', 'clear-capabilities']))).toBe(0);
    const descriptorPath = join(directory, 'quoravel.component.json');
    const descriptor = JSON.parse(await readFile(descriptorPath, 'utf8')) as { manifest: { version: string; provides?: string[] } };
    descriptor.manifest.version = '2.0.0';
    descriptor.manifest.provides = [];
    await writeFile(descriptorPath, JSON.stringify(descriptor));
    expect(await updateCommand(parseArgs(['update', 'clear-capabilities']))).toBe(0);
    const registry = JSON.parse(await readFile(join(root, '.quoravel/components.json'), 'utf8')) as { components: Array<{ id: string; provides?: string[] }> };
    expect(registry.components[0]?.provides).toEqual([]);
  });

  it('refuses to update a component when a generated file has user edits', async () => {
    const root = await tempProject();
    const directory = await component(root, 'protected-update');
    vi.spyOn(console, 'log').mockImplementation(() => undefined);
    expect(await addCommand(parseArgs(['add', 'protected-update']))).toBe(0);
    await writeFile(join(root, 'src/widget.ts'), 'user data');
    await writeFile(join(directory, 'src/widget.ts'), 'new generated version');
    const descriptorPath = join(directory, 'quoravel.component.json');
    const descriptor = JSON.parse(await readFile(descriptorPath, 'utf8')) as { manifest: { version: string } };
    descriptor.manifest.version = '2.0.0';
    await writeFile(descriptorPath, JSON.stringify(descriptor));
    await expect(updateCommand(parseArgs(['update', 'protected-update']))).rejects.toThrow('diubah atau hilang');
    expect(await readFile(join(root, 'src/widget.ts'), 'utf8')).toBe('user data');
  });

  it('preserves a shared file when one of its owners is removed', async () => {
    const root = await tempProject();
    await component(root, 'first');
    await component(root, 'second');
    vi.spyOn(console, 'log').mockImplementation(() => undefined);
    expect(await addCommand(parseArgs(['add', 'first']))).toBe(0);
    expect(await addCommand(parseArgs(['add', 'second']))).toBe(0);
    expect(await removeCommand(parseArgs(['remove', 'first']))).toBe(0);
    expect(await readFile(join(root, 'src/widget.ts'), 'utf8')).toBe('export const widget = 1;');
    expect(await removeCommand(parseArgs(['remove', 'second']))).toBe(0);
    await expect(readFile(join(root, 'src/widget.ts'), 'utf8')).rejects.toThrow();
  });

  it('does not delete user-modified files during component removal', async () => {
    const root = await tempProject();
    await component(root, 'editable');
    vi.spyOn(console, 'log').mockImplementation(() => undefined);
    expect(await addCommand(parseArgs(['add', 'editable']))).toBe(0);
    await writeFile(join(root, 'src/widget.ts'), 'user content');
    expect(await removeCommand(parseArgs(['remove', 'editable']))).toBe(0);
    expect(await readFile(join(root, 'src/widget.ts'), 'utf8')).toBe('user content');
  });

  it('previews removal without mutating files or the ownership registry', async () => {
    const root = await tempProject();
    await component(root, 'preview');
    vi.spyOn(console, 'log').mockImplementation(() => undefined);
    expect(await addCommand(parseArgs(['add', 'preview']))).toBe(0);
    const before = await readFile(join(root, '.quoravel/components.json'), 'utf8');
    expect(await removeCommand(parseArgs(['remove', 'preview', '--dry-run']))).toBe(0);
    expect(await readFile(join(root, 'src/widget.ts'), 'utf8')).toBe('export const widget = 1;');
    expect(await readFile(join(root, '.quoravel/components.json'), 'utf8')).toBe(before);
  });

  it('lists installed components and reports an empty project', async () => {
    const root = await tempProject();
    vi.spyOn(console, 'log').mockImplementation(() => undefined);
    expect(await listComponentsCommand()).toBe(0);
    await component(root, 'listed');
    const descriptorPath = join(root, 'listed', 'quoravel.component.json');
    const descriptor = JSON.parse(await readFile(descriptorPath, 'utf8')) as { manifest: Record<string, unknown> };
    descriptor.manifest.provides = ['listing.catalog']; await writeFile(descriptorPath, JSON.stringify(descriptor));
    expect(await addCommand(parseArgs(['add', 'listed']))).toBe(0);
    const output = vi.spyOn(console, 'log').mockImplementation(() => undefined);
    expect(await listComponentsCommand()).toBe(0);
    expect(output.mock.calls.flat().join(' ')).toContain('listing.catalog');
    expect(await inspectCommand(parseArgs([]))).toBe(0);
    expect(output.mock.calls.flat().join(' ')).toContain('capabilities: listing.catalog');
  });

  it('reports modified files in inspect and fails doctor on drift', async () => {
    const root = await tempProject();
    await component(root, 'diagnostic');
    vi.spyOn(console, 'log').mockImplementation(() => undefined);
    expect(await addCommand(parseArgs(['add', 'diagnostic']))).toBe(0);
    await writeFile(join(root, 'src/widget.ts'), 'changed');
    expect(await inspectCommand(parseArgs(['inspect', '--json']))).toBe(0);
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    expect(await doctorCommand()).toBe(1);
  });

  it('rejects incompatible Quoravel engine constraints before writing files', async () => {
    const root = await tempProject();
    await component(root, 'quoravel-incompatible', { engines: { quoravel: '>=999.0.0' } });
    await expect(addCommand(parseArgs(['add', 'quoravel-incompatible']))).rejects.toThrow('membutuhkan Quoravel');
    await expect(readFile(join(root, 'src/widget.ts'), 'utf8')).rejects.toThrow();
  });

  it('rejects incompatible Node engine constraints before writing files', async () => {
    const root = await tempProject();
    await component(root, 'node-incompatible', { engines: { node: '>=999' } });
    await expect(addCommand(parseArgs(['add', 'node-incompatible']))).rejects.toThrow('membutuhkan Node');
    await expect(readFile(join(root, 'src/widget.ts'), 'utf8')).rejects.toThrow();
  });

  it('rejects declared capability conflicts using installed component metadata', async () => {
    const root = await tempProject();
    await component(root, 'storage-s3'); await component(root, 'storage-local');
    const firstPath = join(root, 'storage-s3', 'quoravel.component.json');
    const first = JSON.parse(await readFile(firstPath, 'utf8')) as { manifest: Record<string, unknown> };
    first.manifest.provides = ['storage.driver']; await writeFile(firstPath, JSON.stringify(first));
    const secondPath = join(root, 'storage-local', 'quoravel.component.json');
    const second = JSON.parse(await readFile(secondPath, 'utf8')) as { manifest: Record<string, unknown> };
    second.manifest.conflicts = [{ capability: 'storage.driver' }]; await writeFile(secondPath, JSON.stringify(second));
    vi.spyOn(console, 'log').mockImplementation(() => undefined);
    expect(await addCommand(parseArgs(['add', 'storage-s3']))).toBe(0);
    await expect(addCommand(parseArgs(['add', 'storage-local']))).rejects.toThrow('konflik dengan capability storage.driver');
    expect(await readFile(join(root, '.quoravel/components.json'), 'utf8')).not.toContain('storage-local');
  });

  it('rejects component ID conflicts with already installed components', async () => {
    const root = await tempProject();
    await component(root, 'base');
    await component(root, 'conflicting', { conflicts: [{ id: 'base' }] });
    vi.spyOn(console, 'log').mockImplementation(() => undefined);
    expect(await addCommand(parseArgs(['add', 'base']))).toBe(0);
    await expect(addCommand(parseArgs(['add', 'conflicting']))).rejects.toThrow('konflik dengan base');
  });

  it('rejects descriptor traversal before reading or writing outside the component root', async () => {
    const root = await tempProject();
    const directory = await component(root, 'unsafe');
    const descriptorPath = join(directory, 'quoravel.component.json');
    const descriptor = JSON.parse(await readFile(descriptorPath, 'utf8')) as { files: Array<{ path: string }> };
    descriptor.files[0]!.path = '../escape.ts';
    await writeFile(descriptorPath, JSON.stringify(descriptor));
    await expect(addCommand(parseArgs(['add', 'unsafe']))).rejects.toThrow('traversal');
    await expect(readFile(join(root, 'escape.ts'), 'utf8')).rejects.toThrow();
  });
});
