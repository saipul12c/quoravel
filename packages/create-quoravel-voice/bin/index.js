#!/usr/bin/env node
import { fileURLToPath } from 'node:url';
import { ScaffoldError, scaffold } from 'create-quoravel/scaffold';

const packageRoot = fileURLToPath(new URL('..', import.meta.url));

try {
  await scaffold({
    packageRoot,
    starterName: 'default-app',
    templatePackage: 'create-quoravel',
    usage: 'npx create-quoravel-voice@beta <nama-app> [--install]',
    preset: {
      slug: 'voice',
      title: 'Voice',
      description: 'Aplikasi berbasis suara',
      category: 'ai',
      features: ['Transkripsi suara', 'Sintesis suara', 'Perintah suara'],
    },
  });
} catch (error) {
  if (error instanceof ScaffoldError) {
    console.error(error.message);
    process.exit(1);
  }
  throw error;
}
