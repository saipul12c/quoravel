#!/usr/bin/env node
import { fileURLToPath } from 'node:url';
import { ScaffoldError, scaffold } from 'create-quoravel/scaffold';

const packageRoot = fileURLToPath(new URL('..', import.meta.url));

try {
  await scaffold({
    packageRoot,
    starterName: 'default-app',
    templatePackage: 'create-quoravel',
    usage: 'npx create-quoravel-quiz@beta <nama-app> [--install]',
    preset: {
      slug: 'quiz',
      title: 'Aplikasi Kuis',
      description: 'Aplikasi kuis',
      category: 'education',
      features: ['Pembuatan kuis dan bank pertanyaan', 'Mode latihan dan ujian', 'Skor dan pembahasan jawaban'],
    },
  });
} catch (error) {
  if (error instanceof ScaffoldError) {
    console.error(error.message);
    process.exit(1);
  }
  throw error;
}
