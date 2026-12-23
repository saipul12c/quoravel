#!/usr/bin/env node
import { fileURLToPath } from 'node:url';
import { ScaffoldError, scaffold } from 'create-quoravel/scaffold';

const packageRoot = fileURLToPath(new URL('..', import.meta.url));

try {
  await scaffold({
    packageRoot,
    starterName: 'default-app',
    templatePackage: 'create-quoravel',
    usage: 'npx create-quoravel-headless@beta <nama-app> [--install]',
    preset: {
      slug: 'headless',
      title: 'Headless',
      description: 'Aplikasi headless',
      category: 'architecture',
      features: ['API-first tanpa asumsi UI', 'Konten siap dikonsumsi klien apa pun', 'Autentikasi token untuk aplikasi eksternal'],
    },
  });
} catch (error) {
  if (error instanceof ScaffoldError) {
    console.error(error.message);
    process.exit(1);
  }
  throw error;
}
