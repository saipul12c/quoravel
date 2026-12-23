/**
 * @quoravel/filesystem
 *
 * Filesystem abstraction: adapters share one small async interface so
 * local, in-memory or remote storage can be swapped at the call site.
 */

export interface FileStat {
  path: string;
  size: number;
  isDirectory: boolean;
  updatedAt: number;
}

export interface FilesystemAdapter {
  exists(path: string): Promise<boolean>;
  read(path: string): Promise<string>;
  write(path: string, contents: string): Promise<void>;
  append(path: string, contents: string): Promise<void>;
  delete(path: string): Promise<boolean>;
  stat(path: string): Promise<FileStat | null>;
  list(directory: string): Promise<FileStat[]>;
}

/** Collapses separators, `.` segments and resolves `..` segments. */
export function normalizePath(path: string): string {
  if (typeof path !== 'string') throw new TypeError('Path harus berupa string.');
  const stack: string[] = [];
  for (const part of path.replace(/\\\\/g, '/').split('/')) {
    if (part === '' || part === '.') continue;
    if (part === '..') {
      stack.pop();
      continue;
    }
    stack.push(part);
  }
  return stack.join('/');
}

function byteLength(value: string): number {
  return new TextEncoder().encode(value).byteLength;
}

interface MemoryEntry {
  contents: string;
  updatedAt: number;
}

/** In-memory adapter, handy for tests and ephemeral storage. */
export class MemoryFilesystem implements FilesystemAdapter {
  private readonly files = new Map<string, MemoryEntry>();
  private clock = 0;

  private assertFilePathAvailable(key: string): void {
    const segments = key.split('/');
    for (let index = 1; index < segments.length; index += 1) {
      const ancestor = segments.slice(0, index).join('/');
      if (this.files.has(ancestor)) {
        throw new Error(`Path bertabrakan dengan berkas yang sudah ada: ${ancestor}`);
      }
    }
    for (const existing of this.files.keys()) {
      if (existing.startsWith(key + '/')) {
        throw new Error(`Path bertabrakan dengan direktori yang sudah ada: ${key}`);
      }
    }
  }

  async exists(path: string): Promise<boolean> {
    const key = normalizePath(path);
    return this.files.has(key) || [...this.files.keys()].some((entry) => entry.startsWith(key ? key + '/' : ''));
  }

  async read(path: string): Promise<string> {
    const entry = this.files.get(normalizePath(path));
    if (!entry) throw new Error(`Berkas tidak ditemukan: ${path}`);
    return entry.contents;
  }

  async write(path: string, contents: string): Promise<void> {
    const key = normalizePath(path);
    if (!key) throw new Error('Path berkas tidak boleh kosong atau root.');
    if (typeof contents !== 'string') throw new TypeError('Isi berkas harus berupa string.');
    this.assertFilePathAvailable(key);
    this.files.set(key, { contents, updatedAt: ++this.clock });
  }

  async append(path: string, contents: string): Promise<void> {
    const key = normalizePath(path);
    if (!key) throw new Error('Path berkas tidak boleh kosong atau root.');
    if (typeof contents !== 'string') throw new TypeError('Isi berkas harus berupa string.');
    this.assertFilePathAvailable(key);
    const current = this.files.get(key)?.contents ?? '';
    this.files.set(key, { contents: current + contents, updatedAt: ++this.clock });
  }

  async delete(path: string): Promise<boolean> {
    return this.files.delete(normalizePath(path));
  }

  async stat(path: string): Promise<FileStat | null> {
    const key = normalizePath(path);
    const entry = this.files.get(key);
    if (entry) {
      return { path: key, size: byteLength(entry.contents), isDirectory: false, updatedAt: entry.updatedAt };
    }

    const prefix = key ? key + '/' : '';
    let updatedAt = 0;
    let found = false;
    for (const [filePath, file] of this.files) {
      if (filePath.startsWith(prefix)) {
        found = true;
        updatedAt = Math.max(updatedAt, file.updatedAt);
      }
    }
    return found ? { path: key, size: 0, isDirectory: true, updatedAt } : null;
  }

  async list(directory: string): Promise<FileStat[]> {
    const prefix = normalizePath(directory);
    const childPrefix = prefix ? prefix + '/' : '';
    const stats = new Map<string, FileStat>();

    for (const [path, entry] of this.files) {
      const relative = prefix
        ? (path.startsWith(childPrefix) ? path.slice(childPrefix.length) : null)
        : path;
      if (relative === null || relative.length === 0) continue;

      const separator = relative.indexOf('/');
      if (separator === -1) {
        stats.set(path, {
          path,
          size: byteLength(entry.contents),
          isDirectory: false,
          updatedAt: entry.updatedAt,
        });
        continue;
      }

      const directoryPath = prefix
        ? prefix + '/' + relative.slice(0, separator)
        : relative.slice(0, separator);
      const existing = stats.get(directoryPath);
      stats.set(directoryPath, {
        path: directoryPath,
        size: 0,
        isDirectory: true,
        updatedAt: Math.max(existing?.updatedAt ?? 0, entry.updatedAt),
      });
    }

    return [...stats.values()].sort((a, b) => a.path.localeCompare(b.path));
  }

  async copy(from: string, to: string): Promise<void> {
    await this.write(to, await this.read(from));
  }
}
