#!/usr/bin/env node
import { fileURLToPath } from 'node:url';
import { ScaffoldError, scaffold } from 'create-quoravel/scaffold';

const packageRoot = fileURLToPath(new URL('..', import.meta.url));

try {
  await scaffold({
    packageRoot,
    starterName: 'default-app',
    templatePackage: 'create-quoravel',
    usage: 'npx create-quoravel-cron@beta <nama-app> [--install]',
    preset: {
      slug: 'cron',
      title: 'Cron',
      description: 'Sistem cron jobs',
      category: 'integration',
      features: ['Penjadwalan cron', 'Tugas berkala', 'Riwayat eksekusi'],
    },
  });
} catch (error) {
  if (error instanceof ScaffoldError) {
    console.error(error.message);
    process.exit(1);
  }
  throw error;
}
