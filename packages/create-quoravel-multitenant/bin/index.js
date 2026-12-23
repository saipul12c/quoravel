#!/usr/bin/env node
import { fileURLToPath } from 'node:url';
import { ScaffoldError, scaffold } from 'create-quoravel/scaffold';

const packageRoot = fileURLToPath(new URL('..', import.meta.url));

try {
  await scaffold({
    packageRoot,
    starterName: 'default-app',
    templatePackage: 'create-quoravel',
    usage: 'npx create-quoravel-multitenant@beta <nama-app> [--install]',
    preset: {
      slug: 'multitenant',
      title: 'Multi-tenant',
      description: 'Aplikasi multi-tenant',
      category: 'architecture',
      features: ['Isolasi data per tenant dalam satu instalasi', 'Resolusi tenant dari domain atau header', 'Konfigurasi dan tema per tenant'],
    },
  });
} catch (error) {
  if (error instanceof ScaffoldError) {
    console.error(error.message);
    process.exit(1);
  }
  throw error;
}
