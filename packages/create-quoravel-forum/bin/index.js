#!/usr/bin/env node
import { fileURLToPath } from 'node:url';
import { ScaffoldError, scaffold } from 'create-quoravel/scaffold';

const packageRoot = fileURLToPath(new URL('..', import.meta.url));

try {
  await scaffold({
    packageRoot,
    starterName: 'default-app',
    templatePackage: 'create-quoravel',
    usage: 'npx create-quoravel-forum@beta <nama-app> [--install]',
    preset: {
      slug: 'forum',
      title: 'Forum',
      description: 'Forum komunitas',
      category: 'website',
      features: ['Topik dan balasan', 'Kategori dan tag', 'Profil anggota dan moderasi'],
    },
  });
} catch (error) {
  if (error instanceof ScaffoldError) {
    console.error(error.message);
    process.exit(1);
  }
  throw error;
}
