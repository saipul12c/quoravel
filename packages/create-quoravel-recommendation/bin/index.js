#!/usr/bin/env node
import { fileURLToPath } from 'node:url';
import { ScaffoldError, scaffold } from 'create-quoravel/scaffold';

const packageRoot = fileURLToPath(new URL('..', import.meta.url));

try {
  await scaffold({
    packageRoot,
    starterName: 'default-app',
    templatePackage: 'create-quoravel',
    usage: 'npx create-quoravel-recommendation@beta <nama-app> [--install]',
    preset: {
      slug: 'recommendation',
      title: 'Recommendation',
      description: 'Sistem rekomendasi',
      category: 'data',
      features: ['Profil preferensi', 'Skor rekomendasi', 'Umpan balik pengguna'],
    },
  });
} catch (error) {
  if (error instanceof ScaffoldError) {
    console.error(error.message);
    process.exit(1);
  }
  throw error;
}
