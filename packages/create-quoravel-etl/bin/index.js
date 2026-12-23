#!/usr/bin/env node
import { fileURLToPath } from 'node:url';
import { ScaffoldError, scaffold } from 'create-quoravel/scaffold';

const packageRoot = fileURLToPath(new URL('..', import.meta.url));

try {
  await scaffold({
    packageRoot,
    starterName: 'default-app',
    templatePackage: 'create-quoravel',
    usage: 'npx create-quoravel-etl@beta <nama-app> [--install]',
    preset: {
      slug: 'etl',
      title: 'ETL',
      description: 'Extract, transform, load',
      category: 'data',
      features: ['Ekstraksi sumber data', 'Transformasi data', 'Pemuatan ke tujuan'],
    },
  });
} catch (error) {
  if (error instanceof ScaffoldError) {
    console.error(error.message);
    process.exit(1);
  }
  throw error;
}
