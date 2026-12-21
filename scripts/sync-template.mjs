import { cp, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const starter = join(root, 'starters', 'default-app');
const targets = [join(root, 'packages', 'cli', 'template'), join(root, 'packages', 'create-quoravel', 'template')];
const ignored = new Set(['node_modules', 'dist', '.quoravel', '.env', 'database.sqlite']);

for (const target of targets) {
  await rm(target, { recursive: true, force: true });
  await cp(starter, target, {
    recursive: true,
    filter: (source) => !ignored.has(source.split(/[\\/]/).pop() ?? ''),
  });
  console.log(`Templat disalin ke ${target}`);
}
