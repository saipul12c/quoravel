#!/usr/bin/env node
import { fileURLToPath } from 'node:url';
import { ScaffoldError, scaffold } from 'create-quoravel/scaffold';

const packageRoot = fileURLToPath(new URL('..', import.meta.url));

try {
  await scaffold({
    packageRoot,
    starterName: 'default-app',
    templatePackage: 'create-quoravel',
    usage: 'npx create-quoravel-data-visualization@beta <nama-app> [--install]',
    preset: {
      slug: 'data-visualization',
      title: 'Data Visualization',
      description: 'Visualisasi data',
      category: 'data',
      features: ['Grafik dan chart', 'Peta dan heatmap', 'Ekspor visualisasi'],
    },
  });
} catch (error) {
  if (error instanceof ScaffoldError) {
    console.error(error.message);
    process.exit(1);
  }
  throw error;
}
