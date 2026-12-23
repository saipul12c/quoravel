#!/usr/bin/env node
import { fileURLToPath } from 'node:url';
import { ScaffoldError, scaffold } from 'create-quoravel/scaffold';

const packageRoot = fileURLToPath(new URL('..', import.meta.url));

try {
  await scaffold({
    packageRoot,
    starterName: 'default-app',
    templatePackage: 'create-quoravel',
    usage: 'npx create-quoravel-workflow@beta <nama-app> [--install]',
    preset: {
      slug: 'workflow',
      title: 'Workflow',
      description: 'Otomasi alur kerja',
      category: 'business',
      features: ['Definisi alur kerja', 'Pemicu otomatis', 'Riwayat eksekusi'],
    },
  });
} catch (error) {
  if (error instanceof ScaffoldError) {
    console.error(error.message);
    process.exit(1);
  }
  throw error;
}
