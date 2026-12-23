#!/usr/bin/env node
import { fileURLToPath } from 'node:url';
import { ScaffoldError, scaffold } from 'create-quoravel/scaffold';

const packageRoot = fileURLToPath(new URL('..', import.meta.url));

try {
  await scaffold({
    packageRoot,
    starterName: 'default-app',
    templatePackage: 'create-quoravel',
    usage: 'npx create-quoravel-kiosk@beta <nama-app> [--install]',
    preset: {
      slug: 'kiosk',
      title: 'Kiosk',
      description: 'Aplikasi kiosk',
      category: 'developer',
      features: ['Mode layar penuh tanpa interaksi sistem', 'Pengaturan otomatis dan pemulihan sesi', 'Antarmuka sentuh yang tahan lama'],
    },
  });
} catch (error) {
  if (error instanceof ScaffoldError) {
    console.error(error.message);
    process.exit(1);
  }
  throw error;
}
