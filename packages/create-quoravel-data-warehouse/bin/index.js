#!/usr/bin/env node
import { fileURLToPath } from 'node:url';
import { ScaffoldError, scaffold } from 'create-quoravel/scaffold';

const packageRoot = fileURLToPath(new URL('..', import.meta.url));

try {
  await scaffold({
    packageRoot,
    starterName: 'default-app',
    templatePackage: 'create-quoravel',
    usage: 'npx create-quoravel-data-warehouse@beta <nama-app> [--install]',
    preset: {
      slug: 'data-warehouse',
      title: 'Data Warehouse',
      description: 'Data warehouse',
      category: 'data',
      features: ['Skema bintang', 'Penyimpanan kolumnar', 'Kueri analitik cepat'],
    },
  });
} catch (error) {
  if (error instanceof ScaffoldError) {
    console.error(error.message);
    process.exit(1);
  }
  throw error;
}
