#!/usr/bin/env node
import { fileURLToPath } from 'node:url';
import { ScaffoldError, scaffold } from 'create-quoravel/scaffold';

const packageRoot = fileURLToPath(new URL('..', import.meta.url));

try {
  await scaffold({
    packageRoot,
    starterName: 'default-app',
    templatePackage: 'create-quoravel',
    usage: 'npx create-quoravel-ai-agent@beta <nama-app> [--install]',
    preset: {
      slug: 'ai-agent',
      title: 'AI Agent',
      description: 'Platform AI agent',
      category: 'ai',
      features: ['Orkestrasi agen', 'Pemanggilan tool', 'Memori agen'],
    },
  });
} catch (error) {
  if (error instanceof ScaffoldError) {
    console.error(error.message);
    process.exit(1);
  }
  throw error;
}
