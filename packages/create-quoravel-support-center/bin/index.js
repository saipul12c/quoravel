#!/usr/bin/env node
import { fileURLToPath } from 'node:url';
import { ScaffoldError, scaffold } from 'create-quoravel/scaffold';

const packageRoot = fileURLToPath(new URL('..', import.meta.url));

try {
  await scaffold({
    packageRoot,
    starterName: 'default-app',
    templatePackage: 'create-quoravel',
    usage: 'npx create-quoravel-support-center@beta <nama-app> [--install]',
    preset: {
      slug: 'support-center',
      title: 'Support Center',
      description: 'Pusat dukungan',
      category: 'communication',
      features: ['Portal bantuan', 'Artikel panduan', 'Formulir kontak'],
    },
  });
} catch (error) {
  if (error instanceof ScaffoldError) {
    console.error(error.message);
    process.exit(1);
  }
  throw error;
}
