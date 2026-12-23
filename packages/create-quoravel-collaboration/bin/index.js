#!/usr/bin/env node
import { fileURLToPath } from 'node:url';
import { ScaffoldError, scaffold } from 'create-quoravel/scaffold';

const packageRoot = fileURLToPath(new URL('..', import.meta.url));

try {
  await scaffold({
    packageRoot,
    starterName: 'default-app',
    templatePackage: 'create-quoravel',
    usage: 'npx create-quoravel-collaboration@beta <nama-app> [--install]',
    preset: {
      slug: 'collaboration',
      title: 'Team Collaboration',
      description: 'Kolaborasi tim',
      category: 'communication',
      features: ['Ruang kerja tim', 'Berbagi dokumen', 'Manajemen tugas'],
    },
  });
} catch (error) {
  if (error instanceof ScaffoldError) {
    console.error(error.message);
    process.exit(1);
  }
  throw error;
}
