import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';

import tailwindConfig from '../../telwin.config';

const requireFromHere = createRequire(import.meta.url);

let cached: string | null = null;

/**
 * Resolves and reads the Tailwind CSS entry pinned by the starter config.
 * Throws a descriptive error when the optional peer dependency is not installed.
 */
export async function tailwindStylesheet(): Promise<string> {
  if (cached !== null) return cached;

  let entry: string;
  try {
    entry = requireFromHere.resolve(tailwindConfig.entry);
  } catch {
    throw new Error(
      `Tailwind CSS tidak ditemukan pada "${tailwindConfig.entry}". ` +
        'Pasang tailwindcss@4.3.0 atau sesuaikan entry di konfigurasi starter.',
    );
  }

  cached = await readFile(entry, 'utf8');
  return cached;
}

/** Joins conditional class names. */
export function tailwindClass(...classes: Array<string | false | null | undefined>): string {
  return classes.filter(Boolean).join(' ');
}

/** @deprecated Use tailwindClass. */
export const telwinClass = tailwindClass;
