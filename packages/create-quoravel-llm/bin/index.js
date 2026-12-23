#!/usr/bin/env node
import { fileURLToPath } from 'node:url';
import { ScaffoldError, scaffold } from 'create-quoravel/scaffold';

const packageRoot = fileURLToPath(new URL('..', import.meta.url));

try {
  await scaffold({
    packageRoot,
    starterName: 'default-app',
    templatePackage: 'create-quoravel',
    usage: 'npx create-quoravel-llm@beta <nama-app> [--install]',
    preset: {
      slug: 'llm',
      title: 'LLM',
      description: 'Integrasi large language model',
      category: 'ai',
      features: ['Koneksi penyedia model', 'Manajemen prompt', 'Streaming respons'],
    },
  });
} catch (error) {
  if (error instanceof ScaffoldError) {
    console.error(error.message);
    process.exit(1);
  }
  throw error;
}
