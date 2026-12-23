#!/usr/bin/env node
import { fileURLToPath } from 'node:url';
import { ScaffoldError, scaffold } from 'create-quoravel/scaffold';

const packageRoot = fileURLToPath(new URL('..', import.meta.url));

try {
  await scaffold({
    packageRoot,
    starterName: 'default-app',
    templatePackage: 'create-quoravel',
    usage: 'npx create-quoravel-examination@beta <nama-app> [--install]',
    preset: {
      slug: 'examination',
      title: 'Sistem Ujian',
      description: 'Sistem ujian',
      category: 'education',
      features: ['Bank soal dan paket ujian', 'Ujian berwaktu dengan pengawasan', 'Penilaian otomatis dan hasil'],
    },
  });
} catch (error) {
  if (error instanceof ScaffoldError) {
    console.error(error.message);
    process.exit(1);
  }
  throw error;
}
