#!/usr/bin/env node
import { fileURLToPath } from 'node:url';
import { ScaffoldError, scaffold } from 'create-quoravel/scaffold';

const packageRoot = fileURLToPath(new URL('..', import.meta.url));

try {
  await scaffold({
    packageRoot,
    starterName: 'default-app',
    templatePackage: 'create-quoravel',
    usage: 'npx create-quoravel-invoicing@beta <nama-app> [--install]',
    preset: {
      slug: 'invoicing',
      title: 'Invoicing',
      description: 'Sistem faktur',
      category: 'business',
      features: ['Pembuatan faktur', 'Pelacakan status pembayaran', 'Data klien dan item'],
    },
  });
} catch (error) {
  if (error instanceof ScaffoldError) {
    console.error(error.message);
    process.exit(1);
  }
  throw error;
}
