#!/usr/bin/env node
import { fileURLToPath } from 'node:url';
import { ScaffoldError, scaffold } from 'create-quoravel/scaffold';

const packageRoot = fileURLToPath(new URL('..', import.meta.url));

try {
  await scaffold({
    packageRoot,
    starterName: 'default-app',
    templatePackage: 'create-quoravel',
    usage: 'npx create-quoravel-logistics@beta <nama-app> [--install]',
    preset: {
      slug: 'logistics',
      title: 'Logistics',
      description: 'Sistem logistik',
      category: 'industry',
      features: ['Manajemen pengiriman dan resi', 'Pelacakan armada dan gudang', 'Optimasi rute pengiriman'],
    },
  });
} catch (error) {
  if (error instanceof ScaffoldError) {
    console.error(error.message);
    process.exit(1);
  }
  throw error;
}
