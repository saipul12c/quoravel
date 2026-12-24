import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const packagesRoot = join(root, 'packages');
const startersRoot = join(root, 'starters');

async function listFiles(directory, prefix = '') {
  const files = [];
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const relative = join(prefix, entry.name);
    if (entry.isDirectory()) files.push(...await listFiles(join(directory, entry.name), relative));
    else files.push(relative);
  }
  return files;
}

async function packageDirectories() {
  const entries = await readdir(packagesRoot, { withFileTypes: true });
  const directories = [];
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const manifestPath = join(packagesRoot, entry.name, 'package.json');
    try {
      const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
      directories.push({ directory: entry.name, manifest });
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
  }
  return directories;
}

function assertCount(label, actual, expected) {
  assert.equal(actual, expected, `Inventaris ${label} berubah: ditemukan ${actual}, target audit ${expected}. Perbarui audit dan pengujian secara eksplisit.`);
}

const packages = await packageDirectories();
const generators = packages.filter(({ manifest }) =>
  manifest.name === 'create-quoravel' || manifest.name.startsWith('create-quoravel-'));
const implementations = packages.filter(({ manifest }) =>
  manifest.name !== 'create-quoravel' && !manifest.name.startsWith('create-quoravel-'));

assertCount('paket implementasi', implementations.length, 128);
assertCount('paket generator/installer', generators.length, 111);

const packagesWithoutTests = [];
for (const item of implementations) {
  const files = await listFiles(join(packagesRoot, item.directory));
  if (!files.some((file) => /(?:^|\/)[^/]+\.(?:test|spec)\.[cm]?[jt]sx?$/.test(file))) {
    packagesWithoutTests.push(item.manifest.name);
  }
}
assert.deepEqual(packagesWithoutTests, [], `Paket implementasi tanpa tes lokal: ${packagesWithoutTests.join(', ')}`);

const starterEntries = (await readdir(startersRoot, { withFileTypes: true }))
  .filter((entry) => entry.isDirectory())
  .map((entry) => entry.name)
  .sort();
assertCount('starter aplikasi', starterEntries.length, 10);

const e2eSource = await readFile(join(root, 'e2e', 'starters.spec.ts'), 'utf8');
const startersMissingE2E = starterEntries.filter((starter) => !e2eSource.includes(`'${starter}'`));
assert.deepEqual(startersMissingE2E, [], `Starter belum tercantum dalam E2E: ${startersMissingE2E.join(', ')}`);

for (const { manifest } of generators) {
  const bin = typeof manifest.bin === 'string' ? manifest.bin : Object.values(manifest.bin ?? {})[0];
  assert.ok(bin, `Generator ${manifest.name} tidak mendeklarasikan executable bin.`);
}

console.log([
  'Inventaris ekosistem tervalidasi:',
  `- ${implementations.length}/128 paket implementasi; seluruhnya memiliki tes lokal.`,
  `- ${generators.length}/111 paket generator/installer; seluruhnya mendeklarasikan executable.`,
  `- ${starterEntries.length}/10 starter; seluruhnya tercantum dalam E2E.`,
].join('\\n'));
