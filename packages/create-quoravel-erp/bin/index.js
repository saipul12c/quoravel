#!/usr/bin/env node
import { fileURLToPath } from 'node:url';
import { ScaffoldError, scaffold } from 'create-quoravel/scaffold';

const packageRoot = fileURLToPath(new URL('..', import.meta.url));

try {
  await scaffold({
    packageRoot,
    starterName: 'default-app',
    templatePackage: 'create-quoravel',
    usage: 'npx create-quoravel-erp@beta <nama-app> [--install]',
    preset: {
      slug: 'erp',
      title: 'ERP',
      description: 'Enterprise resource planning',
      category: 'business',
      features: ['Modul keuangan dan akuntansi', 'Manajemen pembelian dan penjualan', 'Dasbor operasional terpadu'],
    },
  });
} catch (error) {
  if (error instanceof ScaffoldError) {
    console.error(error.message);
    process.exit(1);
  }
  throw error;
}
