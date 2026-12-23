#!/usr/bin/env node
import { fileURLToPath } from 'node:url';
import { ScaffoldError, scaffold } from 'create-quoravel/scaffold';

const packageRoot = fileURLToPath(new URL('..', import.meta.url));

try {
  await scaffold({
    packageRoot,
    starterName: 'default-app',
    templatePackage: 'create-quoravel',
    usage: 'npx create-quoravel-browser-extension@beta <nama-app> [--install]',
    preset: {
      slug: 'browser-extension',
      title: 'Browser Extension',
      description: 'Ekstensi browser',
      category: 'developer',
      features: ['Manifest ekstensi untuk Chrome dan Firefox', 'Content script dan background worker', 'Popup dan halaman opsi pengaturan'],
    },
  });
} catch (error) {
  if (error instanceof ScaffoldError) {
    console.error(error.message);
    process.exit(1);
  }
  throw error;
}
