#!/usr/bin/env node
import { fileURLToPath } from 'node:url';
import { ScaffoldError, scaffold } from 'create-quoravel/scaffold';

const packageRoot = fileURLToPath(new URL('..', import.meta.url));

try {
  await scaffold({
    packageRoot,
    starterName: 'default-app',
    templatePackage: 'create-quoravel',
    usage: 'npx create-quoravel-reporting@beta <nama-app> [--install]',
    preset: {
      slug: 'reporting',
      title: 'Reporting',
      description: 'Sistem laporan',
      category: 'data',
      features: ['Template laporan', 'Ekspor PDF dan CSV', 'Penjadwalan laporan'],
    },
  });
} catch (error) {
  if (error instanceof ScaffoldError) {
    console.error(error.message);
    process.exit(1);
  }
  throw error;
}
