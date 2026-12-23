#!/usr/bin/env node
import { fileURLToPath } from 'node:url';
import { ScaffoldError, scaffold } from 'create-quoravel/scaffold';

const packageRoot = fileURLToPath(new URL('..', import.meta.url));

try {
  await scaffold({
    packageRoot,
    starterName: 'default-app',
    templatePackage: 'create-quoravel',
    usage: 'npx create-quoravel-crm@beta <nama-app> [--install]',
    preset: {
      slug: 'crm',
      title: 'CRM',
      description: 'Customer relationship management',
      category: 'business',
      features: ['Manajemen kontak dan perusahaan', 'Pipeline peluang penjualan', 'Catatan aktivitas pelanggan'],
    },
  });
} catch (error) {
  if (error instanceof ScaffoldError) {
    console.error(error.message);
    process.exit(1);
  }
  throw error;
}
