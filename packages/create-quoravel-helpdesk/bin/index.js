#!/usr/bin/env node
import { fileURLToPath } from 'node:url';
import { ScaffoldError, scaffold } from 'create-quoravel/scaffold';

const packageRoot = fileURLToPath(new URL('..', import.meta.url));

try {
  await scaffold({
    packageRoot,
    starterName: 'default-app',
    templatePackage: 'create-quoravel',
    usage: 'npx create-quoravel-helpdesk@beta <nama-app> [--install]',
    preset: {
      slug: 'helpdesk',
      title: 'Helpdesk',
      description: 'Layanan bantuan',
      category: 'communication',
      features: ['Tiket dukungan', 'Antrean agen', 'Basis pengetahuan'],
    },
  });
} catch (error) {
  if (error instanceof ScaffoldError) {
    console.error(error.message);
    process.exit(1);
  }
  throw error;
}
