#!/usr/bin/env node
import { fileURLToPath } from 'node:url';
import { ScaffoldError, scaffold } from 'create-quoravel/scaffold';

const packageRoot = fileURLToPath(new URL('..', import.meta.url));

try {
  await scaffold({
    packageRoot,
    starterName: 'default-app',
    templatePackage: 'create-quoravel',
    usage: 'npx create-quoravel-project-management@beta <nama-app> [--install]',
    preset: {
      slug: 'project-management',
      title: 'Project Management',
      description: 'Manajemen proyek',
      category: 'business',
      features: ['Daftar proyek dan tenggat', 'Tugas dan penanggung jawab', 'Progres dan milestone'],
    },
  });
} catch (error) {
  if (error instanceof ScaffoldError) {
    console.error(error.message);
    process.exit(1);
  }
  throw error;
}
