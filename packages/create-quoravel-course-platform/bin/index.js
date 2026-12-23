#!/usr/bin/env node
import { fileURLToPath } from 'node:url';
import { ScaffoldError, scaffold } from 'create-quoravel/scaffold';

const packageRoot = fileURLToPath(new URL('..', import.meta.url));

try {
  await scaffold({
    packageRoot,
    starterName: 'default-app',
    templatePackage: 'create-quoravel',
    usage: 'npx create-quoravel-course-platform@beta <nama-app> [--install]',
    preset: {
      slug: 'course-platform',
      title: 'Platform Kursus',
      description: 'Platform kursus',
      category: 'education',
      features: ['Katalog kursus', 'Pendaftaran dan pembayaran', 'Sertifikat kelulusan'],
    },
  });
} catch (error) {
  if (error instanceof ScaffoldError) {
    console.error(error.message);
    process.exit(1);
  }
  throw error;
}
