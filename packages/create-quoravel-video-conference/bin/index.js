#!/usr/bin/env node
import { fileURLToPath } from 'node:url';
import { ScaffoldError, scaffold } from 'create-quoravel/scaffold';

const packageRoot = fileURLToPath(new URL('..', import.meta.url));

try {
  await scaffold({
    packageRoot,
    starterName: 'default-app',
    templatePackage: 'create-quoravel',
    usage: 'npx create-quoravel-video-conference@beta <nama-app> [--install]',
    preset: {
      slug: 'video-conference',
      title: 'Video Conference',
      description: 'Konferensi video',
      category: 'communication',
      features: ['Rapat video', 'Berbagi layar', 'Jadwal pertemuan'],
    },
  });
} catch (error) {
  if (error instanceof ScaffoldError) {
    console.error(error.message);
    process.exit(1);
  }
  throw error;
}
