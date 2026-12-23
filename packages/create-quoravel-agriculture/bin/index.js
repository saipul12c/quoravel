#!/usr/bin/env node
import { fileURLToPath } from 'node:url';
import { ScaffoldError, scaffold } from 'create-quoravel/scaffold';

const packageRoot = fileURLToPath(new URL('..', import.meta.url));

try {
  await scaffold({
    packageRoot,
    starterName: 'default-app',
    templatePackage: 'create-quoravel',
    usage: 'npx create-quoravel-agriculture@beta <nama-app> [--install]',
    preset: {
      slug: 'agriculture',
      title: 'Agriculture',
      description: 'Sistem pertanian',
      category: 'industry',
      features: ['Manajemen lahan dan tanaman', 'Jadwal tanam dan panen', 'Stok hasil panen dan penjualan'],
    },
  });
} catch (error) {
  if (error instanceof ScaffoldError) {
    console.error(error.message);
    process.exit(1);
  }
  throw error;
}
