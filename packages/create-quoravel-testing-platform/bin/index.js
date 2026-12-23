#!/usr/bin/env node
import { fileURLToPath } from 'node:url';
import { ScaffoldError, scaffold } from 'create-quoravel/scaffold';

const packageRoot = fileURLToPath(new URL('..', import.meta.url));

try {
  await scaffold({
    packageRoot,
    starterName: 'default-app',
    templatePackage: 'create-quoravel',
    usage: 'npx create-quoravel-testing-platform@beta <nama-app> [--install]',
    preset: {
      slug: 'testing-platform',
      title: 'Testing Platform',
      description: 'Platform pengujian',
      category: 'developer',
      features: ['Harness unit, integrasi, dan e2e', 'Fixture dan data uji terisolasi', 'Laporan cakupan dan integrasi CI'],
    },
  });
} catch (error) {
  if (error instanceof ScaffoldError) {
    console.error(error.message);
    process.exit(1);
  }
  throw error;
}
