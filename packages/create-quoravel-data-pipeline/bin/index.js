#!/usr/bin/env node
import { fileURLToPath } from 'node:url';
import { ScaffoldError, scaffold } from 'create-quoravel/scaffold';

const packageRoot = fileURLToPath(new URL('..', import.meta.url));

try {
  await scaffold({
    packageRoot,
    starterName: 'default-app',
    templatePackage: 'create-quoravel',
    usage: 'npx create-quoravel-data-pipeline@beta <nama-app> [--install]',
    preset: {
      slug: 'data-pipeline',
      title: 'Data Pipeline',
      description: 'Pipeline data',
      category: 'data',
      features: ['Orkestrasi alur data', 'Transformasi bertahap', 'Pemantauan pipeline'],
    },
  });
} catch (error) {
  if (error instanceof ScaffoldError) {
    console.error(error.message);
    process.exit(1);
  }
  throw error;
}
