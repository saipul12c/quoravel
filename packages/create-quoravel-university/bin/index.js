#!/usr/bin/env node
import { fileURLToPath } from 'node:url';
import { ScaffoldError, scaffold } from 'create-quoravel/scaffold';

const packageRoot = fileURLToPath(new URL('..', import.meta.url));

try {
  await scaffold({
    packageRoot,
    starterName: 'default-app',
    templatePackage: 'create-quoravel',
    usage: 'npx create-quoravel-university@beta <nama-app> [--install]',
    preset: {
      slug: 'university',
      title: 'Platform Universitas',
      description: 'Platform universitas',
      category: 'education',
      features: ['Program studi dan mata kuliah', 'KRS dan jadwal kuliah', 'Nilai dan transkrip mahasiswa'],
    },
  });
} catch (error) {
  if (error instanceof ScaffoldError) {
    console.error(error.message);
    process.exit(1);
  }
  throw error;
}
