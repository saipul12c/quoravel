import { describe, expect, it } from 'vitest';
import { MemoryFilesystem, normalizePath } from './index.js';

describe('normalizePath', () => {
  it('normalizes separators and resolves parent segments without escaping its root', () => {
    expect(normalizePath('a\\\\b/./c/../file.txt')).toBe('a/b/file.txt');
    expect(normalizePath('../../private.txt')).toBe('private.txt');
  });
});

describe('MemoryFilesystem', () => {
  it('lists immediate files and child directories', async () => {
    const filesystem = new MemoryFilesystem();
    await filesystem.write('README.md', 'root');
    await filesystem.write('src/index.ts', 'entry');
    await filesystem.write('src/nested/deep.ts', 'deep');
    await filesystem.write('tests/filesystem.test.ts', 'test');

    const root = await filesystem.list('');
    expect(root.map(({ path, isDirectory }) => [path, isDirectory])).toEqual([
      ['README.md', false],
      ['src', true],
      ['tests', true],
    ]);

    const source = await filesystem.list('src');
    expect(source.map(({ path, isDirectory }) => [path, isDirectory])).toEqual([
      ['src/index.ts', false],
      ['src/nested', true],
    ]);
    expect(source.find((item) => item.path === 'src/nested')).toMatchObject({
      size: 0,
      isDirectory: true,
    });
  });

  it('treats implicit directories consistently and rejects file-directory conflicts', async () => {
    const filesystem = new MemoryFilesystem();
    await filesystem.write('docs/guide.md', 'guide');

    await expect(filesystem.exists('docs')).resolves.toBe(true);
    await expect(filesystem.stat('docs')).resolves.toMatchObject({
      path: 'docs',
      isDirectory: true,
      size: 0,
    });
    await expect(filesystem.write('docs', 'not a directory')).rejects.toThrow(/bertabrakan/);

    await filesystem.write('single-file', 'file');
    await expect(filesystem.write('single-file/child.txt', 'child')).rejects.toThrow(/bertabrakan/);
    await expect(filesystem.append('single-file/child.txt', 'child')).rejects.toThrow(/bertabrakan/);
  });

  it('returns an empty list for an unknown directory', async () => {
    const filesystem = new MemoryFilesystem();
    await filesystem.write('src/index.ts', 'entry');
    await expect(filesystem.list('missing')).resolves.toEqual([]);
  });

  it('copies, stats and deletes files using normalized paths', async () => {
    const filesystem = new MemoryFilesystem();
    await filesystem.write('src/./index.ts', 'hello');
    await filesystem.copy('src/index.ts', 'dist/index.ts');

    expect(await filesystem.read('dist/index.ts')).toBe('hello');
    expect(await filesystem.stat('dist/index.ts')).toMatchObject({
      path: 'dist/index.ts',
      size: 5,
      isDirectory: false,
    });
    await expect(filesystem.delete('dist/../dist/index.ts')).resolves.toBe(true);
    await expect(filesystem.exists('dist/index.ts')).resolves.toBe(false);
  });
});
