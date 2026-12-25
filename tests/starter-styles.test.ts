import { readFile } from 'node:fs/promises';
import { describe, expect, it } from 'vitest';

const styleSheets = [
  'admin-app',
  'auth-app',
  'blog-app',
  'default-app',
  'ecommerce-app',
  'frontend-app',
  'saas-app',
  'telwincss-app',
] as const;

describe('starter stylesheet accessibility baseline', () => {
  it.each(styleSheets)('%s exposes keyboard focus and reduced-motion rules', async (starter) => {
    const css = await readFile(new URL(`../starters/${starter}/resources/styles/app.css`, import.meta.url), 'utf8');
    expect(css).toMatch(/:focus-visible\s*\{/);
    expect(css).toContain('prefers-reduced-motion: reduce');
    expect(css).toContain('max-width: 640px');
  });
});
