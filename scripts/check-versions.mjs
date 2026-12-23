import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const root = JSON.parse(readFileSync('package.json', 'utf8'));
const expected = root.version;
const manifests = [
  ...readdirSync('packages', { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => join('packages', entry.name, 'package.json')),
  'packages/cli/template/package.json',
  'starters/default-app/package.json',
];

if (!/^0\\.\\d+\\.\\d+-beta\\.\\d+$/.test(expected)) {
  throw new Error(`Expected a beta pre-release version, received "${expected}".`);
}

const mismatches = [];
for (const path of manifests) {
  const pkg = JSON.parse(readFileSync(path, 'utf8'));
  if (pkg.version !== expected) {
    mismatches.push(`${path}: expected ${expected}, received ${pkg.version}`);
  }
}

if (mismatches.length > 0) {
  console.error('Quoravel version lockstep check failed:');
  for (const mismatch of mismatches) console.error(`- ${mismatch}`);
  process.exitCode = 1;
} else {
  console.log(`Quoravel version lockstep check passed: ${expected} (${manifests.length} package manifests + root workspace).`);
}
