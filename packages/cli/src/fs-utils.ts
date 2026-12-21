import { access, cp, mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';

export async function pathExists(path: string): Promise<boolean> {
  try {
    await access(path);
    return true;
  } catch {
    return false;
  }
}

export async function isDirectory(path: string): Promise<boolean> {
  try {
    return (await stat(path)).isDirectory();
  } catch {
    return false;
  }
}

export interface CopyOptions {
  ignore?: string[];
}

/** Recursively copies a directory, skipping ignored entry names. */
export async function copyDir(source: string, target: string, options: CopyOptions = {}): Promise<void> {
  const ignore = new Set(options.ignore ?? []);
  await mkdir(target, { recursive: true });
  await cp(source, target, {
    recursive: true,
    filter: (src) => !ignore.has(basename(src)),
  });
}

export async function readJson<T = Record<string, unknown>>(path: string): Promise<T> {
  return JSON.parse(await readFile(path, 'utf8')) as T;
}

export async function writeJson(path: string, value: unknown): Promise<void> {
  await writeFile(path, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
}

/** Walks up from `start` looking for a file, returns its directory or null. */
export async function findUp(start: string, file: string): Promise<string | null> {
  let current = start;
  for (;;) {
    if (await pathExists(join(current, file))) return current;
    const parent = dirname(current);
    if (parent === current) return null;
    current = parent;
  }
}
