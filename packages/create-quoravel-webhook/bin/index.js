#!/usr/bin/env node
import { fileURLToPath } from 'node:url';
import { ScaffoldError, scaffold } from 'create-quoravel/scaffold';

const packageRoot = fileURLToPath(new URL('..', import.meta.url));

try {
  await scaffold({
    packageRoot,
    starterName: 'default-app',
    templatePackage: 'create-quoravel',
    usage: 'npx create-quoravel-webhook@beta <nama-app> [--install]',
    preset: {
      slug: 'webhook',
      title: 'Webhook',
      description: 'Platform webhook',
      category: 'integration',
      features: ['Endpoint webhook', 'Verifikasi tanda tangan', 'Pengiriman ulang otomatis'],
    },
  });
} catch (error) {
  if (error instanceof ScaffoldError) {
    console.error(error.message);
    process.exit(1);
  }
  throw error;
}
