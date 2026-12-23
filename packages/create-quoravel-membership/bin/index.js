#!/usr/bin/env node
import { fileURLToPath } from 'node:url';
import { ScaffoldError, scaffold } from 'create-quoravel/scaffold';

const packageRoot = fileURLToPath(new URL('..', import.meta.url));

try {
  await scaffold({
    packageRoot,
    starterName: 'default-app',
    templatePackage: 'create-quoravel',
    usage: 'npx create-quoravel-membership@beta <nama-app> [--install]',
    preset: {
      slug: 'membership',
      title: 'Keanggotaan',
      description: 'Platform keanggotaan',
      category: 'website',
      features: ['Paket dan langganan', 'Area anggota khusus', 'Penagihan dan invoice'],
    },
  });
} catch (error) {
  if (error instanceof ScaffoldError) {
    console.error(error.message);
    process.exit(1);
  }
  throw error;
}
