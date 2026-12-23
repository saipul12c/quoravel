#!/usr/bin/env node
import { fileURLToPath } from 'node:url';
import { ScaffoldError, scaffold } from 'create-quoravel/scaffold';

const packageRoot = fileURLToPath(new URL('..', import.meta.url));

try {
  await scaffold({
    packageRoot,
    starterName: 'default-app',
    templatePackage: 'create-quoravel',
    usage: 'npx create-quoravel-serverless@beta <nama-app> [--install]',
    preset: {
      slug: 'serverless',
      title: 'Serverless',
      description: 'Aplikasi serverless',
      category: 'architecture',
      features: ['Handler tanpa state siap deploy ke function runtime', 'Integrasi API gateway dan antrean peristiwa', 'Skala otomatis mengikuti permintaan'],
    },
  });
} catch (error) {
  if (error instanceof ScaffoldError) {
    console.error(error.message);
    process.exit(1);
  }
  throw error;
}
