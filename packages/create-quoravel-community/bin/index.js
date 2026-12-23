#!/usr/bin/env node
import { fileURLToPath } from 'node:url';
import { ScaffoldError, scaffold } from 'create-quoravel/scaffold';

const packageRoot = fileURLToPath(new URL('..', import.meta.url));

try {
  await scaffold({
    packageRoot,
    starterName: 'default-app',
    templatePackage: 'create-quoravel',
    usage: 'npx create-quoravel-community@beta <nama-app> [--install]',
    preset: {
      slug: 'community',
      title: 'Komunitas',
      description: 'Platform komunitas',
      category: 'website',
      features: ['Profil dan keanggotaan', 'Grup diskusi', 'Acara dan pengumuman'],
    },
  });
} catch (error) {
  if (error instanceof ScaffoldError) {
    console.error(error.message);
    process.exit(1);
  }
  throw error;
}
