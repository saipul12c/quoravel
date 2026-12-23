#!/usr/bin/env node
import { fileURLToPath } from 'node:url';
import { ScaffoldError, scaffold } from 'create-quoravel/scaffold';

const packageRoot = fileURLToPath(new URL('..', import.meta.url));

try {
  await scaffold({
    packageRoot,
    starterName: 'default-app',
    templatePackage: 'create-quoravel',
    usage: 'npx create-quoravel-restaurant@beta <nama-app> [--install]',
    preset: {
      slug: 'restaurant',
      title: 'Restaurant',
      description: 'Sistem restoran',
      category: 'industry',
      features: ['Menu dan pesanan', 'Manajemen meja dan reservasi', 'Kasir dan laporan penjualan'],
    },
  });
} catch (error) {
  if (error instanceof ScaffoldError) {
    console.error(error.message);
    process.exit(1);
  }
  throw error;
}
