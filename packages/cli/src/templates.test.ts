import { describe, expect, it } from 'vitest';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { locateStarter } from './templates.js';

describe('locateStarter', () => {
  it('prefers the canonical workspace starter over a potentially stale packed copy', async () => {
    const expected = resolve(fileURLToPath(new URL('../../../starters/default-app', import.meta.url)));
    await expect(locateStarter()).resolves.toBe(expected);
  });
});
