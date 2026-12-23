#!/usr/bin/env node
import { fileURLToPath } from 'node:url';
import { ScaffoldError, scaffold } from 'create-quoravel/scaffold';

const packageRoot = fileURLToPath(new URL('..', import.meta.url));

try {
  await scaffold({
    packageRoot,
    starterName: 'default-app',
    templatePackage: 'create-quoravel',
    usage: 'npx create-quoravel-pwa@beta <nama-app> [--install]',
    preset: {
      slug: 'pwa',
      title: 'PWA',
      description: 'Progressive Web App',
      category: 'developer',
      features: ['Dapat dipasang di perangkat pengguna', 'Service worker dan cache offline', 'Manifest aplikasi dan pengalaman seperti aplikasi native'],
    },
  });
} catch (error) {
  if (error instanceof ScaffoldError) {
    console.error(error.message);
    process.exit(1);
  }
  throw error;
}
