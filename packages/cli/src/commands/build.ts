import { join, relative } from 'node:path';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { gzipSync } from 'node:zlib';
import { build } from 'esbuild';
import { loadConfig } from '../config.js';

const NATIVE_EXTERNALS = ['better-sqlite3', 'pg', 'argon2'];
const UI_BUDGET_BYTES = 12 * 1024;

/**
 * `quora build`: produces `dist/server` (Node ESM) and `dist/client`
 * (hashed assets + manifest), enforcing the 12 KB gzip UI budget.
 */
export async function buildCommand(): Promise<number> {
  const cwd = process.cwd();
  const config = await loadConfig(cwd);
  const dist = join(cwd, 'dist');
  const serverOut = join(dist, 'server');
  const clientOut = join(dist, 'client');

  await mkdir(serverOut, { recursive: true });

  await build({
    entryPoints: [join(cwd, config.server ?? 'server.ts')],
    bundle: true,
    platform: 'node',
    format: 'esm',
    target: 'node20',
    outdir: serverOut,
    sourcemap: true,
    external: NATIVE_EXTERNALS,
    define: { 'process.env.NODE_ENV': '"production"' },
    logLevel: 'warning',
  });
  console.log('✔ Server dibundel: dist/server');

  if (!config.client) return 0;

  const entries = Array.isArray(config.client) ? config.client : [config.client];
  const result = await build({
    entryPoints: entries.map((entry) => join(cwd, entry)),
    bundle: true,
    platform: 'browser',
    format: 'esm',
    splitting: true,
    outdir: clientOut,
    entryNames: '[name]-[hash]',
    assetNames: '[name]-[hash]',
    minify: true,
    metafile: true,
    define: { 'process.env.NODE_ENV': '"production"' },
    logLevel: 'warning',
  });

  const manifest: Record<string, string> = {};
  for (const [output, info] of Object.entries(result.metafile.outputs)) {
    if (info.entryPoint && output.endsWith('.js')) {
      manifest[info.entryPoint] = relative(clientOut, join(cwd, output)).replace(/\\/g, '/');
    }
  }
  await writeFile(join(clientOut, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
  console.log('✔ Klien dibundel: dist/client (manifest.json)');

  let uiGzipTotal = 0;
  for (const [output, info] of Object.entries(result.metafile.outputs)) {
    if (!output.endsWith('.js')) continue;
    const includesUi = Object.keys(info.inputs).some((input) => {
      const normalized = input.replace(/\\/g, '/');
      return normalized.includes('@quoravel/ui') || normalized.includes('packages/ui/');
    });
    if (!includesUi) continue;
    const gzipped = gzipSync(await readFile(join(cwd, output))).byteLength;
    uiGzipTotal += gzipped;
    console.log(`  UI chunk ${output}: ${(gzipped / 1024).toFixed(2)} KB gzip`);
  }

  if (uiGzipTotal > UI_BUDGET_BYTES) {
    console.error(
      `✘ Anggaran bundel @quoravel/ui terlampaui: ${(uiGzipTotal / 1024).toFixed(2)} KB > 12 KB gzip.`,
    );
    return 1;
  }
  if (uiGzipTotal > 0) {
    console.log(`✔ Anggaran @quoravel/ui terpenuhi: ${(uiGzipTotal / 1024).toFixed(2)} KB gzip.`);
  }

  return 0;
}
