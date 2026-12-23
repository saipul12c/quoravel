#!/usr/bin/env node
import { fileURLToPath } from 'node:url';
import { ScaffoldError, scaffold } from 'create-quoravel/scaffold';

const packageRoot = fileURLToPath(new URL('..', import.meta.url));

try {
  await scaffold({
    packageRoot,
    starterName: 'default-app',
    templatePackage: 'create-quoravel',
    usage: 'npx create-quoravel-distributed@beta <nama-app> [--install]',
    preset: {
      slug: 'distributed',
      title: 'Distributed',
      description: 'Sistem distributed application',
      category: 'architecture',
      features: ['Pemisahan layanan berdasarkan domain', 'Komunikasi antar layanan lewat antrean dan RPC', 'Konsistensi data dengan pola saga'],
    },
  });
} catch (error) {
  if (error instanceof ScaffoldError) {
    console.error(error.message);
    process.exit(1);
  }
  throw error;
}
