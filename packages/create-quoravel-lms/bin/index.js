#!/usr/bin/env node
import { fileURLToPath } from 'node:url';
import { ScaffoldError, scaffold } from 'create-quoravel/scaffold';

const packageRoot = fileURLToPath(new URL('..', import.meta.url));

try {
  await scaffold({
    packageRoot,
    starterName: 'default-app',
    templatePackage: 'create-quoravel',
    usage: 'npx create-quoravel-lms@beta <nama-app> [--install]',
    preset: {
      slug: 'lms',
      title: 'Learning Management System',
      description: 'Learning management system',
      category: 'education',
      features: ['Manajemen kursus dan kelas', 'Materi, tugas, dan diskusi', 'Penilaian dan rapor'],
    },
  });
} catch (error) {
  if (error instanceof ScaffoldError) {
    console.error(error.message);
    process.exit(1);
  }
  throw error;
}
