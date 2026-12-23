#!/usr/bin/env node
import { fileURLToPath } from 'node:url';
import { ScaffoldError, scaffold } from 'create-quoravel/scaffold';

const packageRoot = fileURLToPath(new URL('..', import.meta.url));

try {
  await scaffold({
    packageRoot,
    starterName: 'default-app',
    templatePackage: 'create-quoravel',
    usage: 'npx create-quoravel-news-portal@beta <nama-app> [--install]',
    preset: {
      slug: 'news-portal',
      title: 'Portal Berita',
      description: 'Portal berita',
      category: 'website',
      features: ['Redaksi dan editor artikel', 'Kategori dan tag berita', 'SEO dan berita terkini'],
    },
  });
} catch (error) {
  if (error instanceof ScaffoldError) {
    console.error(error.message);
    process.exit(1);
  }
  throw error;
}
