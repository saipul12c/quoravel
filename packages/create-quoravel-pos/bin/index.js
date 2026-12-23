#!/usr/bin/env node
import { fileURLToPath } from 'node:url';
import { ScaffoldError, scaffold } from 'create-quoravel/scaffold';

const packageRoot = fileURLToPath(new URL('..', import.meta.url));

try {
  await scaffold({
    packageRoot,
    starterName: 'default-app',
    templatePackage: 'create-quoravel',
    usage: 'npx create-quoravel-pos@beta <nama-app> [--install]',
    preset: {
      slug: 'pos',
      title: 'POS',
      description: 'Point of sale',
      category: 'business',
      features: ['Transaksi kasir cepat', 'Keranjang dan pembayaran', 'Struk dan riwayat penjualan'],
    },
  });
} catch (error) {
  if (error instanceof ScaffoldError) {
    console.error(error.message);
    process.exit(1);
  }
  throw error;
}
