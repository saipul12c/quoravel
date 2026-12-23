#!/usr/bin/env node
import { fileURLToPath } from 'node:url';
import { ScaffoldError, scaffold } from 'create-quoravel/scaffold';

const packageRoot = fileURLToPath(new URL('..', import.meta.url));

try {
  await scaffold({
    packageRoot,
    starterName: 'default-app',
    templatePackage: 'create-quoravel',
    usage: 'npx create-quoravel-knowledge-base@beta <nama-app> [--install]',
    preset: {
      slug: 'knowledge-base',
      title: 'Knowledge Base',
      description: 'Knowledge base',
      category: 'website',
      features: ['Artikel dan kategori', 'Pencarian dan tag', 'Umpan balik pembaca'],
    },
  });
} catch (error) {
  if (error instanceof ScaffoldError) {
    console.error(error.message);
    process.exit(1);
  }
  throw error;
}
