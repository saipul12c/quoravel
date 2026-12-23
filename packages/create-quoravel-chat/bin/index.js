#!/usr/bin/env node
import { fileURLToPath } from 'node:url';
import { ScaffoldError, scaffold } from 'create-quoravel/scaffold';

const packageRoot = fileURLToPath(new URL('..', import.meta.url));

try {
  await scaffold({
    packageRoot,
    starterName: 'default-app',
    templatePackage: 'create-quoravel',
    usage: 'npx create-quoravel-chat@beta <nama-app> [--install]',
    preset: {
      slug: 'chat',
      title: 'Chat',
      description: 'Aplikasi percakapan',
      category: 'communication',
      features: ['Percakapan real-time', 'Riwayat pesan', 'Ruangan diskusi'],
    },
  });
} catch (error) {
  if (error instanceof ScaffoldError) {
    console.error(error.message);
    process.exit(1);
  }
  throw error;
}
