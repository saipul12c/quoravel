import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';

import telwinConfig from '../../telwin.config';

const requireFromHere = createRequire(import.meta.url);

let cached: string | null = null;

/**
 * Resolves and reads the Telwin CSS entry pinned by `telwin.config.ts`.
 * Throws a descriptive error when the package is not installed.
 */
export async function telwinStylesheet(): Promise<string> {
  if (cached !== null) return cached;

  let entry: string;
  try {
    entry = requireFromHere.resolve(telwinConfig.entry);
  } catch {
    throw new Error(
      `Telwin CSS tidak ditemukan pada "${telwinConfig.entry}". ` +
        'Pastikan paket Telwin 4.3.0 terpasang atau sesuaikan entry di telwin.config.ts.',
    );
  }

  cached = await readFile(entry, 'utf8');
  return cached;
}

/** Joins conditional class names: `telwinClass('btn', isActive && 'btn-primary')`. */
export function telwinClass(...classes: Array<string | false | null | undefined>): string {
  return classes.filter(Boolean).join(' ');
}
