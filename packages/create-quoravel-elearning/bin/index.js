#!/usr/bin/env node
import { fileURLToPath } from 'node:url';
import { ScaffoldError, scaffold } from 'create-quoravel/scaffold';

const packageRoot = fileURLToPath(new URL('..', import.meta.url));

try {
  await scaffold({
    packageRoot,
    starterName: 'default-app',
    templatePackage: 'create-quoravel',
    usage: 'npx create-quoravel-elearning@beta <nama-app> [--install]',
    preset: {
      slug: 'elearning',
      title: 'Platform Pembelajaran Online',
      description: 'Platform pembelajaran online',
      category: 'education',
      features: ['Kursus online dan materi video', 'Kuis interaktif', 'Pelacakan progres belajar'],
    },
  });
} catch (error) {
  if (error instanceof ScaffoldError) {
    console.error(error.message);
    process.exit(1);
  }
  throw error;
}
