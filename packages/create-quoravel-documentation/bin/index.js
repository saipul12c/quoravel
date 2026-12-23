#!/usr/bin/env node
import { fileURLToPath } from 'node:url';
import { ScaffoldError, scaffold } from 'create-quoravel/scaffold';

const packageRoot = fileURLToPath(new URL('..', import.meta.url));

try {
  await scaffold({
    packageRoot,
    starterName: 'default-app',
    templatePackage: 'create-quoravel',
    usage: 'npx create-quoravel-documentation@beta <nama-app> [--install]',
    preset: {
      slug: 'documentation',
      title: 'Dokumentasi',
      description: 'Website dokumentasi',
      category: 'website',
      features: ['Sidebar navigasi dokumen', 'Pencarian konten', 'Markdown dan highlight kode'],
    },
  });
} catch (error) {
  if (error instanceof ScaffoldError) {
    console.error(error.message);
    process.exit(1);
  }
  throw error;
}
