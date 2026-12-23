#!/usr/bin/env node
import { fileURLToPath } from 'node:url';
import { ScaffoldError, scaffold } from 'create-quoravel/scaffold';

const packageRoot = fileURLToPath(new URL('..', import.meta.url));

try {
  await scaffold({
    packageRoot,
    starterName: 'default-app',
    templatePackage: 'create-quoravel',
    usage: 'npx create-quoravel-automation@beta <nama-app> [--install]',
    preset: {
      slug: 'automation',
      title: 'Automation',
      description: 'Platform automasi',
      category: 'integration',
      features: ['Alur otomasi', 'Pemicu peristiwa', 'Aksi terjadwal'],
    },
  });
} catch (error) {
  if (error instanceof ScaffoldError) {
    console.error(error.message);
    process.exit(1);
  }
  throw error;
}
