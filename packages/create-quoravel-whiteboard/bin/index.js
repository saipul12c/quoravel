#!/usr/bin/env node
import { fileURLToPath } from 'node:url';
import { ScaffoldError, scaffold } from 'create-quoravel/scaffold';

const packageRoot = fileURLToPath(new URL('..', import.meta.url));

try {
  await scaffold({
    packageRoot,
    starterName: 'default-app',
    templatePackage: 'create-quoravel',
    usage: 'npx create-quoravel-whiteboard@beta <nama-app> [--install]',
    preset: {
      slug: 'whiteboard',
      title: 'Whiteboard',
      description: 'Papan tulis digital',
      category: 'communication',
      features: ['Kanvas tak terbatas', 'Kolaborasi langsung', 'Ekspor gambar'],
    },
  });
} catch (error) {
  if (error instanceof ScaffoldError) {
    console.error(error.message);
    process.exit(1);
  }
  throw error;
}
