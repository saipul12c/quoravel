#!/usr/bin/env node
import { fileURLToPath } from 'node:url';
import { ScaffoldError, scaffold } from 'create-quoravel/scaffold';

const packageRoot = fileURLToPath(new URL('..', import.meta.url));

try {
  await scaffold({
    packageRoot,
    starterName: 'default-app',
    templatePackage: 'create-quoravel',
    usage: 'npx create-quoravel-accessibility@beta <nama-app> [--install]',
    preset: {
      slug: 'accessibility',
      title: 'Accessibility',
      description: 'Starter aksesibilitas',
      category: 'developer',
      features: ['Markup semantik dan atribut ARIA', 'Navigasi keyboard dan fokus terkelola', 'Kontras warna dan audit a11y'],
    },
  });
} catch (error) {
  if (error instanceof ScaffoldError) {
    console.error(error.message);
    process.exit(1);
  }
  throw error;
}
