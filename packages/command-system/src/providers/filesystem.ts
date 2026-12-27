import { readdir, readFile, realpath, stat, writeFile } from 'node:fs/promises';
import { isAbsolute, join, relative, resolve, sep } from 'node:path';
import type { CommandProvider, JsonSchema } from '../index.js';

export interface FilesystemProviderOptions {
  /** Existing directory that acts as the only accessible filesystem root. */
  root: string;
  /** Maximum UTF-8 file size that can be read. Defaults to 1 MiB. */
  maxReadBytes?: number;
}

const objectSchema = (properties: Record<string, JsonSchema>, required: string[] = []): JsonSchema => ({
  type: 'object', properties, required, additionalProperties: false,
});

function assertInside(root: string, candidate: string): void {
  const rel = relative(root, candidate);
  if (rel === '..' || rel.startsWith(`..${sep}`) || isAbsolute(rel)) {
    throw new Error('Path berada di luar root filesystem yang diizinkan.');
  }
}

function validateRelativePath(value: unknown): string {
  if (typeof value !== 'string' || !value.trim() || isAbsolute(value) || value.includes('\0')) {
    throw new Error('Path harus berupa path relatif yang valid.');
  }
  if (value.split(/[\\/]+/).some((segment) => segment === '..')) {
    throw new Error('Path traversal tidak diizinkan.');
  }
  return value;
}

async function resolveExisting(root: string, value: unknown): Promise<string> {
  const rel = validateRelativePath(value);
  const candidate = resolve(root, rel);
  assertInside(root, candidate);
  const resolved = await realpath(candidate);
  assertInside(root, resolved);
  return resolved;
}

async function resolveNewFile(root: string, value: unknown): Promise<string> {
  const rel = validateRelativePath(value);
  const candidate = resolve(root, rel);
  assertInside(root, candidate);
  const parent = await realpath(resolve(candidate, '..'));
  assertInside(root, parent);
  return join(parent, candidate.slice(candidate.lastIndexOf(sep) + 1));
}

export function createFilesystemProvider(options: FilesystemProviderOptions): CommandProvider {
  if (!options.root.trim()) throw new Error('Filesystem provider membutuhkan root directory.');
  const maxReadBytes = options.maxReadBytes ?? 1024 * 1024;
  if (!Number.isInteger(maxReadBytes) || maxReadBytes < 1) throw new Error('maxReadBytes harus bilangan bulat positif.');
  const base = async (): Promise<string> => realpath(options.root);
  return {
    id: 'quoravel.filesystem',
    version: '1.0.0',
    commands: [
      {
        manifest: {
          id: 'quoravel.filesystem.list',
          name: 'filesystem:list',
          version: '1.0.0',
          description: 'Daftar file dan direktori di dalam root yang diizinkan.',
          domain: 'filesystem',
          owner: 'quoravel.filesystem',
          input: objectSchema({ path: { type: 'string', minLength: 1 } }),
          output: objectSchema({ entries: { type: 'array', items: objectSchema({ name: { type: 'string' }, type: { type: 'string', enum: ['file', 'directory', 'other'] } }, ['name', 'type']) } }, ['entries']),
          risk: 'read',
          idempotent: true,
          capabilities: ['filesystem.read'],
        },
        handler: async (input) => {
          try {
            const root = await base();
            const directory = await resolveExisting(root, input.path ?? '.');
            if (!(await stat(directory)).isDirectory()) return { ok: false, code: 'NOT_DIRECTORY', message: 'Path bukan direktori.' };
            const entries = await readdir(directory, { withFileTypes: true });
            return { ok: true, data: { entries: entries.map((entry) => ({ name: entry.name, type: entry.isFile() ? 'file' : entry.isDirectory() ? 'directory' : 'other' })) } };
          } catch (error) {
            return { ok: false, code: 'FILESYSTEM_ERROR', message: error instanceof Error ? error.message : String(error) };
          }
        },
      },
      {
        manifest: {
          id: 'quoravel.filesystem.read',
          name: 'filesystem:read',
          version: '1.0.0',
          description: 'Baca file UTF-8 di dalam root yang diizinkan.',
          domain: 'filesystem',
          owner: 'quoravel.filesystem',
          input: objectSchema({ path: { type: 'string', minLength: 1 } }, ['path']),
          output: objectSchema({ path: { type: 'string' }, content: { type: 'string' } }, ['path', 'content']),
          risk: 'read',
          idempotent: true,
          capabilities: ['filesystem.read'],
        },
        handler: async (input, context) => {
          try {
            const root = await base();
            const path = await resolveExisting(root, input.path);
            if (!(await stat(path)).isFile()) return { ok: false, code: 'NOT_FILE', message: 'Path bukan file.' };
            if ((await stat(path)).size > maxReadBytes) return { ok: false, code: 'FILE_TOO_LARGE', message: 'Ukuran file melewati batas provider.' };
            const content = await readFile(path, { encoding: 'utf8', signal: context.signal });
            return { ok: true, data: { path: relative(root, path), content } };
          } catch (error) {
            return { ok: false, code: 'FILESYSTEM_ERROR', message: error instanceof Error ? error.message : String(error) };
          }
        },
      },
      {
        manifest: {
          id: 'quoravel.filesystem.create-file',
          name: 'filesystem:create-file',
          version: '1.0.0',
          description: 'Buat file baru tanpa menimpa file yang sudah ada.',
          domain: 'filesystem',
          owner: 'quoravel.filesystem',
          input: objectSchema({ path: { type: 'string', minLength: 1 }, content: { type: 'string', maxLength: maxReadBytes } }, ['path', 'content']),
          output: objectSchema({ path: { type: 'string' }, created: { type: 'boolean' } }, ['path', 'created']),
          risk: 'write',
          approvalRequired: true,
          idempotent: false,
          capabilities: ['filesystem.create'],
        },
        handler: async (input, context) => {
          try {
            const root = await base();
            const path = await resolveNewFile(root, input.path);
            if (new TextEncoder().encode(String(input.content)).byteLength > maxReadBytes) return { ok: false, code: 'CONTENT_TOO_LARGE', message: 'Konten melewati batas ukuran provider.' };
            await writeFile(path, String(input.content), { encoding: 'utf8', flag: 'wx', signal: context.signal });
            return { ok: true, data: { path: relative(root, path), created: true } };
          } catch (error) {
            return { ok: false, code: 'FILESYSTEM_ERROR', message: error instanceof Error ? error.message : String(error) };
          }
        },
      },
    ],
  };
}
