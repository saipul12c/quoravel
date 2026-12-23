#!/usr/bin/env node
import { fileURLToPath } from 'node:url';
import { ScaffoldError, scaffold } from 'create-quoravel/scaffold';

const packageRoot = fileURLToPath(new URL('..', import.meta.url));

try {
  await scaffold({
    packageRoot,
    starterName: 'default-app',
    templatePackage: 'create-quoravel',
    usage: 'npx create-quoravel-monolith@beta <nama-app> [--install]',
    preset: {
      slug: 'monolith',
      title: 'Monolith',
      description: 'Aplikasi monolithic',
      category: 'architecture',
      features: ['Satu proses deploy untuk frontend dan backend', 'Struktur direktori berlapis yang sederhana', 'Cocok untuk tim kecil dan MVP cepat'],
    },
  });
} catch (error) {
  if (error instanceof ScaffoldError) {
    console.error(error.message);
    process.exit(1);
  }
  throw error;
}
