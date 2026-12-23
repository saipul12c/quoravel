#!/usr/bin/env node
import { fileURLToPath } from 'node:url';
import { ScaffoldError, scaffold } from 'create-quoravel/scaffold';

const packageRoot = fileURLToPath(new URL('..', import.meta.url));

try {
  await scaffold({
    packageRoot,
    starterName: 'default-app',
    templatePackage: 'create-quoravel',
    usage: 'npx create-quoravel-desktop@beta <nama-app> [--install]',
    preset: {
      slug: 'desktop',
      title: 'Desktop',
      description: 'Aplikasi desktop',
      category: 'developer',
      features: ['Antarmuka desktop dengan jendela native', 'Integrasi sistem operasi dan tray', 'Distribusi aplikasi lintas platform'],
    },
  });
} catch (error) {
  if (error instanceof ScaffoldError) {
    console.error(error.message);
    process.exit(1);
  }
  throw error;
}
