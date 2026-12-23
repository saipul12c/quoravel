#!/usr/bin/env node
import { fileURLToPath } from 'node:url';
import { ScaffoldError, scaffold } from 'create-quoravel/scaffold';

const packageRoot = fileURLToPath(new URL('..', import.meta.url));

try {
  await scaffold({
    packageRoot,
    starterName: 'default-app',
    templatePackage: 'create-quoravel',
    usage: 'npx create-quoravel-api-gateway@beta <nama-app> [--install]',
    preset: {
      slug: 'api-gateway',
      title: 'API Gateway',
      description: 'API gateway',
      category: 'integration',
      features: ['Routing API', 'Rate limiting', 'Kunci API'],
    },
  });
} catch (error) {
  if (error instanceof ScaffoldError) {
    console.error(error.message);
    process.exit(1);
  }
  throw error;
}
