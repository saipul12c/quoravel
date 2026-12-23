#!/usr/bin/env node
import { fileURLToPath } from 'node:url';
import { ScaffoldError, scaffold } from 'create-quoravel/scaffold';

const packageRoot = fileURLToPath(new URL('..', import.meta.url));

try {
  await scaffold({
    packageRoot,
    starterName: 'default-app',
    templatePackage: 'create-quoravel',
    usage: 'npx create-quoravel-flashcards@beta <nama-app> [--install]',
    preset: {
      slug: 'flashcards',
      title: 'Pembelajaran Flashcard',
      description: 'Pembelajaran flashcard',
      category: 'education',
      features: ['Kartu hafalan dan deck', 'Spaced repetition', 'Progres dan statistik hafalan'],
    },
  });
} catch (error) {
  if (error instanceof ScaffoldError) {
    console.error(error.message);
    process.exit(1);
  }
  throw error;
}
