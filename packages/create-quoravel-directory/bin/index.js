#!/usr/bin/env node
import { fileURLToPath } from 'node:url';
import { ScaffoldError, scaffold } from 'create-quoravel/scaffold';

const packageRoot = fileURLToPath(new URL('..', import.meta.url));

try {
  await scaffold({
    packageRoot,
    starterName: 'default-app',
    templatePackage: 'create-quoravel',
    usage: 'npx create-quoravel-directory@beta <nama-app> [--install]',
    preset: {
      slug: 'directory',
      title: 'Direktori',
      description: 'Website direktori',
      category: 'website',
      features: ['Daftar entri dan kategori', 'Pencarian dan filter', 'Halaman detail dan kontak'],
    },
  });
} catch (error) {
  if (error instanceof ScaffoldError) {
    console.error(error.message);
    process.exit(1);
  }
  throw error;
}
