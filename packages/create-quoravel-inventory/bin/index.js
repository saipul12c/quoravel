#!/usr/bin/env node
import { fileURLToPath } from 'node:url';
import { ScaffoldError, scaffold } from 'create-quoravel/scaffold';

const packageRoot = fileURLToPath(new URL('..', import.meta.url));

try {
  await scaffold({
    packageRoot,
    starterName: 'default-app',
    templatePackage: 'create-quoravel',
    usage: 'npx create-quoravel-inventory@beta <nama-app> [--install]',
    preset: {
      slug: 'inventory',
      title: 'Inventory',
      description: 'Manajemen inventaris',
      category: 'business',
      features: ['Katalog barang dan stok', 'Pergerakan stok masuk dan keluar', 'Peringatan stok minimum'],
    },
  });
} catch (error) {
  if (error instanceof ScaffoldError) {
    console.error(error.message);
    process.exit(1);
  }
  throw error;
}
