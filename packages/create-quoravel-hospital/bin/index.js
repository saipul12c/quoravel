#!/usr/bin/env node
import { fileURLToPath } from 'node:url';
import { ScaffoldError, scaffold } from 'create-quoravel/scaffold';

const packageRoot = fileURLToPath(new URL('..', import.meta.url));

try {
  await scaffold({
    packageRoot,
    starterName: 'default-app',
    templatePackage: 'create-quoravel',
    usage: 'npx create-quoravel-hospital@beta <nama-app> [--install]',
    preset: {
      slug: 'hospital',
      title: 'Hospital',
      description: 'Manajemen rumah sakit',
      category: 'industry',
      features: ['Manajemen pasien dan rawat inap', 'Jadwal dokter dan poli', 'Tagihan dan klaim asuransi'],
    },
  });
} catch (error) {
  if (error instanceof ScaffoldError) {
    console.error(error.message);
    process.exit(1);
  }
  throw error;
}
