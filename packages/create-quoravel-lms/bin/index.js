#!/usr/bin/env node
import { fileURLToPath } from 'node:url';
import { ScaffoldError, scaffold } from 'create-quoravel/scaffold';

const packageRoot = fileURLToPath(new URL('..', import.meta.url));

try {
  await scaffold({
    packageRoot,
    starterName: 'lms-app',
    templatePackage: 'create-quoravel',
    usage: 'npx create-quoravel-lms@beta <nama-app> [--install]',
    preset: {
      slug: 'lms',
      title: 'Learning Management System',
      description: 'A full-stack learning management system with instructor authoring, enrollment, protected lessons, and progress tracking',
      category: 'education',
      features: ['Katalog kursus dan halaman detail', 'Role admin, instructor, dan learner', 'Authoring kursus dan materi oleh instruktur', 'Enrollment dan akses materi khusus peserta', 'Pelacakan progres penyelesaian materi'],
    },
  });
} catch (error) {
  if (error instanceof ScaffoldError) {
    console.error(error.message);
    process.exit(1);
  }
  throw error;
}
