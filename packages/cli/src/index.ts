import { readFile } from 'node:fs/promises';
import { parseArgs } from './args.js';
import { newCommand } from './commands/new.js';
import { devCommand } from './commands/dev.js';
import { buildCommand } from './commands/build.js';
import { migrateCommand } from './commands/migrate.js';

export async function getVersion(): Promise<string> {
  try {
    const pkg = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8')) as {
      version?: string;
    };
    return pkg.version ?? '0.1.0-beta.1';
  } catch {
    return '0.1.0-beta.1';
  }
}

export function helpText(): string {
  return `quora ${''}
Penggunaan: quora <perintah> [opsi]

Perintah:
  new <app>            Buat proyek baru dari templat starter (opsi: --install)
  dev                  Jalankan dev server dengan reload otomatis (opsi: --port <n>)
  build                Hasilkan artefak produksi (dist/server, dist/client)
  migrate              Jalankan migrasi database
  migrate:rollback     Batalkan batch migrasi terakhir
  version              Tampilkan versi
  help                 Tampilkan bantuan ini

Opsi umum:
  --help, -h           Tampilkan bantuan
  --version, -v        Tampilkan versi`;
}

export function printHelp(): void {
  console.log(helpText());
}

/** Entry point for the CLI; returns the process exit code. */
export async function runCli(argv: string[]): Promise<number> {
  const args = parseArgs(argv);

  if (args.flags.version || args.flags.v || args.command === 'version') {
    console.log(await getVersion());
    return 0;
  }

  if (
    args.flags.help ||
    args.flags.h ||
    args.command === undefined ||
    args.command === 'help'
  ) {
    printHelp();
    return 0;
  }

  switch (args.command) {
    case 'new':
      return newCommand(args);
    case 'dev':
      return devCommand(args);
    case 'build':
      return buildCommand();
    case 'migrate':
      return migrateCommand(false);
    case 'migrate:rollback':
      return migrateCommand(true);
    default:
      console.error(`Perintah tidak dikenal: "${args.command}".`);
      printHelp();
      return 1;
  }
}

export { parseArgs } from './args.js';
export type { ParsedArgs } from './args.js';
export type { QuoravelConfig } from './config.js';
