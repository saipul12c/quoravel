#!/usr/bin/env node
import { fileURLToPath } from 'node:url';
import { ScaffoldError, scaffold } from 'create-quoravel/scaffold';

const packageRoot = fileURLToPath(new URL('..', import.meta.url));

try {
  await scaffold({
    packageRoot,
    starterName: 'default-app',
    templatePackage: 'create-quoravel',
    usage: 'npx create-quoravel-modular@beta <nama-app> [--install]',
    preset: {
      slug: 'modular',
      title: 'Modular',
      description: 'Aplikasi modular',
      category: 'architecture',
      features: ['Modul mandiri dengan batas kontrak yang jelas', 'Monolith modular yang mudah dipecah', 'Dependensi antar modul terisolasi'],
    },
  });
} catch (error) {
  if (error instanceof ScaffoldError) {
    console.error(error.message);
    process.exit(1);
  }
  throw error;
}
