#!/usr/bin/env node
import { fileURLToPath } from 'node:url';
import { ScaffoldError, scaffold } from 'create-quoravel/scaffold';

const packageRoot = fileURLToPath(new URL('..', import.meta.url));

try {
  await scaffold({
    packageRoot,
    starterName: 'default-app',
    templatePackage: 'create-quoravel',
    usage: 'npx create-quoravel-travel@beta <nama-app> [--install]',
    preset: {
      slug: 'travel',
      title: 'Travel',
      description: 'Platform perjalanan',
      category: 'industry',
      features: ['Paket wisata dan itinerary', 'Pemesanan dan pembayaran', 'Manajemen pemandu dan transportasi'],
    },
  });
} catch (error) {
  if (error instanceof ScaffoldError) {
    console.error(error.message);
    process.exit(1);
  }
  throw error;
}
