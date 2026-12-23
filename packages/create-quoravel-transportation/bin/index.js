#!/usr/bin/env node
import { fileURLToPath } from 'node:url';
import { ScaffoldError, scaffold } from 'create-quoravel/scaffold';

const packageRoot = fileURLToPath(new URL('..', import.meta.url));

try {
  await scaffold({
    packageRoot,
    starterName: 'default-app',
    templatePackage: 'create-quoravel',
    usage: 'npx create-quoravel-transportation@beta <nama-app> [--install]',
    preset: {
      slug: 'transportation',
      title: 'Transportation',
      description: 'Sistem transportasi',
      category: 'industry',
      features: ['Pemesanan tiket dan jadwal', 'Manajemen armada dan rute', 'Pelacakan perjalanan'],
    },
  });
} catch (error) {
  if (error instanceof ScaffoldError) {
    console.error(error.message);
    process.exit(1);
  }
  throw error;
}
