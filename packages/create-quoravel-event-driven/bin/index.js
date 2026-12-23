#!/usr/bin/env node
import { fileURLToPath } from 'node:url';
import { ScaffoldError, scaffold } from 'create-quoravel/scaffold';

const packageRoot = fileURLToPath(new URL('..', import.meta.url));

try {
  await scaffold({
    packageRoot,
    starterName: 'default-app',
    templatePackage: 'create-quoravel',
    usage: 'npx create-quoravel-event-driven@beta <nama-app> [--install]',
    preset: {
      slug: 'event-driven',
      title: 'Event-driven',
      description: 'Aplikasi event-driven',
      category: 'architecture',
      features: ['Domain event sebagai sumber kebenaran', 'Publisher dan subscriber lewat antrean', 'Pemrosesan asinkron dan idempoten'],
    },
  });
} catch (error) {
  if (error instanceof ScaffoldError) {
    console.error(error.message);
    process.exit(1);
  }
  throw error;
}
