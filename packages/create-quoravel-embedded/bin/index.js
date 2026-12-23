#!/usr/bin/env node
import { fileURLToPath } from 'node:url';
import { ScaffoldError, scaffold } from 'create-quoravel/scaffold';

const packageRoot = fileURLToPath(new URL('..', import.meta.url));

try {
  await scaffold({
    packageRoot,
    starterName: 'default-app',
    templatePackage: 'create-quoravel',
    usage: 'npx create-quoravel-embedded@beta <nama-app> [--install]',
    preset: {
      slug: 'embedded',
      title: 'Embedded',
      description: 'Aplikasi embedded',
      category: 'developer',
      features: ['Runtime ringan untuk perangkat terbatas', 'Kontrol perangkat dan sensor', 'Optimasi memori dan ukuran bundle'],
    },
  });
} catch (error) {
  if (error instanceof ScaffoldError) {
    console.error(error.message);
    process.exit(1);
  }
  throw error;
}
