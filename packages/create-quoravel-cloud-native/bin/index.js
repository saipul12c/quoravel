#!/usr/bin/env node
import { fileURLToPath } from 'node:url';
import { ScaffoldError, scaffold } from 'create-quoravel/scaffold';

const packageRoot = fileURLToPath(new URL('..', import.meta.url));

try {
  await scaffold({
    packageRoot,
    starterName: 'default-app',
    templatePackage: 'create-quoravel',
    usage: 'npx create-quoravel-cloud-native@beta <nama-app> [--install]',
    preset: {
      slug: 'cloud-native',
      title: 'Cloud-native',
      description: 'Aplikasi cloud-native',
      category: 'architecture',
      features: ['Siap container dan orkestrasi Kubernetes', 'Observabilitas, health check, dan konfigurasi 12-factor', 'Deploy deklaratif dengan CI/CD'],
    },
  });
} catch (error) {
  if (error instanceof ScaffoldError) {
    console.error(error.message);
    process.exit(1);
  }
  throw error;
}
