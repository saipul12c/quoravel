#!/usr/bin/env node
import { fileURLToPath } from 'node:url';
import { ScaffoldError, scaffold } from 'create-quoravel/scaffold';

const packageRoot = fileURLToPath(new URL('..', import.meta.url));

try {
  await scaffold({
    packageRoot,
    starterName: 'default-app',
    templatePackage: 'create-quoravel',
    usage: 'npx create-quoravel-portfolio@beta <nama-app> [--install]',
    preset: {
      slug: 'portfolio',
      title: 'Portfolio',
      description: 'Website portofolio',
      category: 'website',
      features: ['Halaman proyek dan studi kasus', 'Profil dan kontak', 'SEO dan Open Graph'],
    },
  });
} catch (error) {
  if (error instanceof ScaffoldError) {
    console.error(error.message);
    process.exit(1);
  }
  throw error;
}
