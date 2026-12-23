#!/usr/bin/env node
import { fileURLToPath } from 'node:url';
import { ScaffoldError, scaffold } from 'create-quoravel/scaffold';

const packageRoot = fileURLToPath(new URL('..', import.meta.url));

try {
  await scaffold({
    packageRoot,
    starterName: 'default-app',
    templatePackage: 'create-quoravel',
    usage: 'npx create-quoravel-school@beta <nama-app> [--install]',
    preset: {
      slug: 'school',
      title: 'Sistem Informasi Sekolah',
      description: 'Sistem informasi sekolah',
      category: 'education',
      features: ['Data siswa, guru, dan kelas', 'Jadwal pelajaran dan absensi', 'Nilai dan rapor'],
    },
  });
} catch (error) {
  if (error instanceof ScaffoldError) {
    console.error(error.message);
    process.exit(1);
  }
  throw error;
}
