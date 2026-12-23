#!/usr/bin/env node
import { fileURLToPath } from 'node:url';
import { ScaffoldError, scaffold } from 'create-quoravel/scaffold';

const packageRoot = fileURLToPath(new URL('..', import.meta.url));

try {
  await scaffold({
    packageRoot,
    starterName: 'default-app',
    templatePackage: 'create-quoravel',
    usage: 'npx create-quoravel-marketplace@beta <nama-app> [--install]',
    preset: {
      slug: 'marketplace',
      title: 'Marketplace',
      description: 'Marketplace',
      category: 'website',
      features: ['Katalog produk dan penjual', 'Keranjang dan checkout', 'Pesanan dan ulasan'],
    },
  });
} catch (error) {
  if (error instanceof ScaffoldError) {
    console.error(error.message);
    process.exit(1);
  }
  throw error;
}
