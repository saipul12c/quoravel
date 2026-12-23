#!/usr/bin/env node
import { fileURLToPath } from 'node:url';
import { ScaffoldError, scaffold } from 'create-quoravel/scaffold';

const packageRoot = fileURLToPath(new URL('..', import.meta.url));

try {
  await scaffold({
    packageRoot,
    starterName: 'default-app',
    templatePackage: 'create-quoravel',
    usage: 'npx create-quoravel-edge@beta <nama-app> [--install]',
    preset: {
      slug: 'edge',
      title: 'Edge',
      description: 'Aplikasi edge computing',
      category: 'architecture',
      features: ['Render dan logika di lokasi terdekat pengguna', 'Cache di tepi jaringan untuk latensi rendah', 'Distribusi global tanpa server pusat'],
    },
  });
} catch (error) {
  if (error instanceof ScaffoldError) {
    console.error(error.message);
    process.exit(1);
  }
  throw error;
}
