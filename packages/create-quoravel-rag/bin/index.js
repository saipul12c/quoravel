#!/usr/bin/env node
import { fileURLToPath } from 'node:url';
import { ScaffoldError, scaffold } from 'create-quoravel/scaffold';

const packageRoot = fileURLToPath(new URL('..', import.meta.url));

try {
  await scaffold({
    packageRoot,
    starterName: 'default-app',
    templatePackage: 'create-quoravel',
    usage: 'npx create-quoravel-rag@beta <nama-app> [--install]',
    preset: {
      slug: 'rag',
      title: 'RAG',
      description: 'Retrieval augmented generation',
      category: 'ai',
      features: ['Pengindeksan dokumen', 'Pencarian konteks', 'Jawaban berbasis sumber'],
    },
  });
} catch (error) {
  if (error instanceof ScaffoldError) {
    console.error(error.message);
    process.exit(1);
  }
  throw error;
}
