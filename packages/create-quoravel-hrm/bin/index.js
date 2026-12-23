#!/usr/bin/env node
import { fileURLToPath } from 'node:url';
import { ScaffoldError, scaffold } from 'create-quoravel/scaffold';

const packageRoot = fileURLToPath(new URL('..', import.meta.url));

try {
  await scaffold({
    packageRoot,
    starterName: 'default-app',
    templatePackage: 'create-quoravel',
    usage: 'npx create-quoravel-hrm@beta <nama-app> [--install]',
    preset: {
      slug: 'hrm',
      title: 'HRM',
      description: 'Human resource management',
      category: 'business',
      features: ['Data karyawan dan departemen', 'Absensi dan cuti', 'Penggajian dasar'],
    },
  });
} catch (error) {
  if (error instanceof ScaffoldError) {
    console.error(error.message);
    process.exit(1);
  }
  throw error;
}
