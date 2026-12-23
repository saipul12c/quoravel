#!/usr/bin/env node
import { fileURLToPath } from 'node:url';
import { ScaffoldError, scaffold } from 'create-quoravel/scaffold';

const packageRoot = fileURLToPath(new URL('..', import.meta.url));

try {
  await scaffold({
    packageRoot,
    starterName: 'default-app',
    templatePackage: 'create-quoravel',
    usage: 'npx create-quoravel-performance@beta <nama-app> [--install]',
    preset: {
      slug: 'performance',
      title: 'Performance',
      description: 'Starter optimasi performa',
      category: 'developer',
      features: ['Code splitting dan lazy loading', 'Cache serta kompresi aset', 'Metrik performa dan profiling'],
    },
  });
} catch (error) {
  if (error instanceof ScaffoldError) {
    console.error(error.message);
    process.exit(1);
  }
  throw error;
}
