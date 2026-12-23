#!/usr/bin/env node
import { fileURLToPath } from 'node:url';
import { ScaffoldError, scaffold } from 'create-quoravel/scaffold';

const packageRoot = fileURLToPath(new URL('..', import.meta.url));

try {
  await scaffold({
    packageRoot,
    starterName: 'default-app',
    templatePackage: 'create-quoravel',
    usage: 'npx create-quoravel-worker@beta <nama-app> [--install]',
    preset: {
      slug: 'worker',
      title: 'Worker',
      description: 'Background worker',
      category: 'integration',
      features: ['Antrean pekerjaan', 'Retry dan timeout', 'Pemantauan status'],
    },
  });
} catch (error) {
  if (error instanceof ScaffoldError) {
    console.error(error.message);
    process.exit(1);
  }
  throw error;
}
