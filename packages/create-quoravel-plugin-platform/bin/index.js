#!/usr/bin/env node
import { fileURLToPath } from 'node:url';
import { ScaffoldError, scaffold } from 'create-quoravel/scaffold';

const packageRoot = fileURLToPath(new URL('..', import.meta.url));

try {
  await scaffold({
    packageRoot,
    starterName: 'default-app',
    templatePackage: 'create-quoravel',
    usage: 'npx create-quoravel-plugin-platform@beta <nama-app> [--install]',
    preset: {
      slug: 'plugin-platform',
      title: 'Plugin Platform',
      description: 'Platform berbasis plugin',
      category: 'architecture',
      features: ['Sistem plugin dengan manifest dan siklus hidup', 'Ekstensi tanpa mengubah inti aplikasi', 'Sandbox dan izin per plugin'],
    },
  });
} catch (error) {
  if (error instanceof ScaffoldError) {
    console.error(error.message);
    process.exit(1);
  }
  throw error;
}
