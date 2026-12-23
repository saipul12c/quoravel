#!/usr/bin/env node
import { fileURLToPath } from 'node:url';
import { ScaffoldError, scaffold } from 'create-quoravel/scaffold';

const packageRoot = fileURLToPath(new URL('..', import.meta.url));

try {
  await scaffold({
    packageRoot,
    starterName: 'default-app',
    templatePackage: 'create-quoravel',
    usage: 'npx create-quoravel-deployment@beta <nama-app> [--install]',
    preset: {
      slug: 'deployment',
      title: 'Deployment',
      description: 'Starter deployment',
      category: 'developer',
      features: ['Konfigurasi container dan environment', 'Pipeline build dan rilis', 'Health check dan observability'],
    },
  });
} catch (error) {
  if (error instanceof ScaffoldError) {
    console.error(error.message);
    process.exit(1);
  }
  throw error;
}
