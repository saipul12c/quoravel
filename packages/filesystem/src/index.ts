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
  const stack: string[] = [];
  for (const part of path.replace(/\\/g, '/').split('/')) {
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

  async exists(path: string): Promise<boolean> {
    return this.files.has(normalizePath(path));
  }

  async read(path: string): Promise<string> {
    const entry = this.files.get(normalizePath(path));
    if (!entry) throw new Error(`Berkas tidak ditemukan: ${path}`);
    return entry.contents;
  }

  async write(path: string, contents: string): Promise<void> {
    this.files.set(normalizePath(path), { contents, updatedAt: ++this.clock });
  }

  async append(path: string, contents: string): Promise<void> {
    const key = normalizePath(path);
    const current = this.files.get(key)?.contents ?? '';
    this.files.set(key, { contents: current + contents, updatedAt: ++this.clock });
  }

  async delete(path: string): Promise<boolean> {
    return this.files.delete(normalizePath(path));
  }

  async stat(path: string): Promise<FileStat | null> {
    const key = normalizePath(path);
    const entry = this.files.get(key);
    if (!entry) return null;
    return { path: key, size: byteLength(entry.contents), isDirectory: false, updatedAt: entry.updatedAt };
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
