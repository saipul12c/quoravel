import { readFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';

/**
 * Verifies the package dependency graph is acyclic (ARCHITECTURE §2.1).
 * Runtime dependencies and peer dependencies count; devDependencies do not.
 */
const root = process.cwd();
const entries = await readdir(join(root, 'packages'), { withFileTypes: true });
const graph = new Map();

for (const entry of entries) {
  if (!entry.isDirectory()) continue;
  const packageJson = JSON.parse(
    await readFile(join(root, 'packages', entry.name, 'package.json'), 'utf8'),
  );
  const deps = Object.keys({
    ...packageJson.dependencies,
    ...packageJson.peerDependencies,
  }).filter((dep) => dep.startsWith('@quoravel/'));
  graph.set(packageJson.name, deps);
}

const visiting = new Set();
const visited = new Set();
const cycles = [];

function visit(name, stack = []) {
  if (visiting.has(name)) {
    const start = stack.indexOf(name);
    cycles.push([...stack.slice(start), name]);
    return;
  }
  if (visited.has(name)) return;

  visiting.add(name);
  stack.push(name);
  for (const dep of graph.get(name) ?? []) visit(dep, stack);
  stack.pop();
  visiting.delete(name);
  visited.add(name);
}

for (const name of graph.keys()) visit(name);

if (cycles.length > 0) {
  console.error('Siklus dependensi antar paket ditemukan:');
  for (const cycle of cycles) console.error(`  ${cycle.join(' -> ')}`);
  process.exit(1);
}

console.log(`Graf dependensi antar paket asiklik (${graph.size} paket).`);
