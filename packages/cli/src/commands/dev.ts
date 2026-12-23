import { join } from 'node:path';
import { spawn } from 'node:child_process';
import type { ChildProcess } from 'node:child_process';
import { mkdir } from 'node:fs/promises';
import { build, context } from 'esbuild';
import type { Plugin } from 'esbuild';
import { flagString } from '../args.js';
import type { ParsedArgs } from '../args.js';
import { loadConfig } from '../config.js';

const NATIVE_EXTERNALS = ['better-sqlite3', 'pg', 'argon2'];

export async function devCommand(args: ParsedArgs): Promise<number> {
  const cwd = process.cwd();
  const config = await loadConfig(cwd);
  const port = Number(flagString(args, 'port') ?? config.port ?? process.env.PORT ?? 3000);
  const outDir = join(cwd, '.quoravel', 'dev');
  const serverOut = join(outDir, 'server.mjs');
  const clientOut = join(outDir, 'client');
  await mkdir(outDir, { recursive: true });

  let child: ChildProcess | null = null;
  let stopping = false;
  let restarting = false;
  let restartQueue: Promise<void> = Promise.resolve();

  const stopServer = (): Promise<void> =>
    new Promise((resolvePromise) => {
      const current = child;
      child = null;
      if (!current || current.exitCode !== null || current.signalCode !== null) {
        resolvePromise();
        return;
      }
      let settled = false;
      const finish = (): void => {
        if (settled) return;
        settled = true;
        resolvePromise();
      };
      current.once('exit', finish);
      current.once('error', finish);
      try {
        current.kill();
      } catch {
        finish();
      }
    });

  const startServer = async (): Promise<void> => {
    if (stopping) return;
    restarting = true;
    await stopServer();
    restarting = false;
    if (stopping) return;

    try {
      child = spawn(process.execPath, [serverOut], {
        stdio: 'inherit',
        env: {
          ...process.env,
          APP_ENV: process.env.APP_ENV ?? 'development',
          PORT: String(port),
          QUORAVEL_ASSETS_DIR: clientOut,
          QUORAVEL_DEV: 'true',
        },
      });
    } catch (error) {
      restarting = false;
      throw error;
    }

    const startedChild = child;
    startedChild.once('error', (error) => {
      if (!stopping) console.error('[quora] server gagal dijalankan:', error.message);
      if (child === startedChild) child = null;
    });
    startedChild.on('exit', (code) => {
      if (child === startedChild) child = null;
      if (!stopping && !restarting) {
        console.log(`[quora] server berhenti (exit ${code ?? 0}); menunggu perubahan berkas ...`);
      }
    });
  };

  const scheduleStart = (): void => {
    restartQueue = restartQueue.then(startServer).catch((error: unknown) => {
      console.error('[quora] gagal menjalankan server:', error);
    });
  };

  const restartPlugin: Plugin = {
    name: 'quora-restart',
    setup(buildApi) {
      buildApi.onEnd((result) => {
        if (result.errors.length === 0) scheduleStart();
      });
    },
  };

  const serverContext = await context({
    entryPoints: [join(cwd, config.server ?? 'server.ts')],
    bundle: true,
    platform: 'node',
    format: 'esm',
    target: 'node20',
    outfile: serverOut,
    sourcemap: true,
    external: NATIVE_EXTERNALS,
    define: { 'process.env.NODE_ENV': '"development"' },
    logLevel: 'warning',
    plugins: [restartPlugin],
  });
  await serverContext.watch();

  let clientContext: Awaited<ReturnType<typeof context>> | null = null;
  if (config.client) {
    const entries = Array.isArray(config.client) ? config.client : [config.client];
    clientContext = await context({
      entryPoints: entries.map((entry) => join(cwd, entry)),
      bundle: true,
      platform: 'browser',
      format: 'esm',
      splitting: true,
      outdir: clientOut,
      entryNames: '[name]',
      sourcemap: true,
      logLevel: 'info',
    });
    await clientContext.watch();
  }

  console.log(`\n  quora dev  →  http://localhost:${port}\n  Tekan Ctrl+C untuk berhenti.\n`);

  await new Promise<void>((resolvePromise) => {
    const stop = (): void => resolvePromise();
    process.once('SIGINT', stop);
    process.once('SIGTERM', stop);
  });

  stopping = true;
  await restartQueue;
  await stopServer();
  await serverContext.dispose();
  await clientContext?.dispose();
  return 0;
}

export async function buildServerOnce(entry: string, outfile: string): Promise<void> {
  await build({
    entryPoints: [entry],
    bundle: true,
    platform: 'node',
    format: 'esm',
    target: 'node20',
    outfile,
    external: NATIVE_EXTERNALS,
  });
}
