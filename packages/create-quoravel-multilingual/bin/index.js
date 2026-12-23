#!/usr/bin/env node
import { fileURLToPath } from 'node:url';
import { ScaffoldError, scaffold } from 'create-quoravel/scaffold';

const packageRoot = fileURLToPath(new URL('..', import.meta.url));

try {
  await scaffold({
    packageRoot,
    starterName: 'default-app',
    templatePackage: 'create-quoravel',
    usage: 'npx create-quoravel-multilingual@beta <nama-app> [--install]',
    preset: {
      slug: 'multilingual',
      title: 'Multilingual',
      description: 'Aplikasi multibahasa',
      category: 'developer',
      features: ['Katalog terjemahan dan manajemen locale', 'Deteksi bahasa pengguna', 'Rute dan konten yang siap i18n'],
    },
  });
} catch (error) {
  if (error instanceof ScaffoldError) {
    console.error(error.message);
    process.exit(1);
  }
  throw error;
}
