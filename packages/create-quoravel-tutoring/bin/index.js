#!/usr/bin/env node
import { fileURLToPath } from 'node:url';
import { ScaffoldError, scaffold } from 'create-quoravel/scaffold';

const packageRoot = fileURLToPath(new URL('..', import.meta.url));

try {
  await scaffold({
    packageRoot,
    starterName: 'default-app',
    templatePackage: 'create-quoravel',
    usage: 'npx create-quoravel-tutoring@beta <nama-app> [--install]',
    preset: {
      slug: 'tutoring',
      title: 'Platform Bimbingan Belajar',
      description: 'Platform bimbingan belajar',
      category: 'education',
      features: ['Jadwal dan sesi tutor', 'Pemesanan dan pembayaran', 'Materi dan evaluasi belajar'],
    },
  });
} catch (error) {
  if (error instanceof ScaffoldError) {
    console.error(error.message);
    process.exit(1);
  }
  throw error;
}
