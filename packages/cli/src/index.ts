import { readFile } from 'node:fs/promises';
import { parseArgs, flagBool } from './args.js';
import { validateManifest } from '@quoravel/command-system';
import type { JsonValue } from '@quoravel/command-system';
import { createCliCommandRegistry, createCliExecutor, parseCommandInput, searchCliCommands } from './ucs.js';
import { createShellCompletion } from './completion.js';

export async function getVersion(): Promise<string> {
  try {
    const pkg = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8')) as { version?: string };
    return pkg.version ?? '0.1.0-beta.1';
  } catch {
    return '0.1.0-beta.1';
  }
}

export function helpText(): string {
  return `quora
Penggunaan: quora <perintah> [opsi]

Perintah:
  new <app>            Buat proyek baru dari templat starter (opsi: --install)
  dev                  Jalankan dev server dengan reload otomatis (opsi: --port <n>)
  build                Hasilkan artefak produksi (dist/server, dist/client)
  migrate              Jalankan migrasi database
  migrate:rollback     Batalkan batch migrasi terakhir (opsi: --approve)
  command:list         Daftar command yang benar-benar terdaftar
  command:search <q>   Cari command berdasarkan nama, domain, atau deskripsi
  command:doctor       Periksa kesehatan manifest dan registry lokal
  command:info <nama>  Detail manifest command
  command:validate <nama> Validasi input JSON (--input <json>)
  command:plan <nama>  Tampilkan rencana tanpa menjalankan handler
  command:run <nama>   Jalankan command terdaftar (--input <json>)
  command:list --names Daftar nama command untuk integrasi shell
  completion <shell>   Cetak completion script (bash, zsh, fish)
  version              Tampilkan versi
  help                 Tampilkan bantuan ini

Opsi umum:
  --dry-run            Buat rencana tanpa efek samping
  --approve            Konfirmasi eksplisit untuk command berisiko
  --json               Keluarkan data dalam JSON
  --help, -h           Tampilkan bantuan
  --version, -v        Tampilkan versi`;
}

export function printHelp(): void { console.log(helpText()); }

function printJson(value: unknown): void { console.log(JSON.stringify(value, null, 2)); }

/** Entry point for the CLI; returns the process exit code. */
export async function runCli(argv: string[]): Promise<number> {
  let args: ReturnType<typeof parseArgs>;
  try { args = parseArgs(argv); }
  catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    return 1;
  }
  if (args.flags.version || args.flags.v || args.command === 'version') {
    console.log(await getVersion());
    return 0;
  }
  if (args.flags.help || args.flags.h || args.command === undefined || args.command === 'help') {
    printHelp();
    return 0;
  }

  const command = args.command!;
  if (command === 'completion') {
    const shell = args.positionals[0];
    if (!shell) { console.error('Penggunaan: quora completion <bash|zsh|fish>'); return 1; }
    try { console.log(createShellCompletion(shell)); return 0; }
    catch (error) { console.error(error instanceof Error ? error.message : String(error)); return 1; }
  }
  if (command === 'command:search') {
    const query = args.positionals.join(' ').trim().toLocaleLowerCase();
    if (!query) { console.error('Penggunaan: quora command:search <kata-kunci>'); return 1; }
    const matches = searchCliCommands(createCliCommandRegistry(), query);
    if (flagBool(args, 'json')) printJson(matches);
    else if (matches.length) for (const manifest of matches) console.log(`${manifest.name.padEnd(20)} ${manifest.description}`);
    else console.log(`Tidak ada command yang cocok dengan: ${query}`);
    return 0;
  }
  if (command === 'command:doctor') {
    const registry = createCliCommandRegistry();
    const manifests = registry.list();
    const diagnostics = manifests.flatMap((manifest) => validateManifest(manifest).map((message) => ({
      command: manifest.name, code: 'INVALID_MANIFEST', message,
    })));
    const report = {
      ok: diagnostics.length === 0,
      registry: { commandCount: manifests.length, domainCount: new Set(manifests.map((item) => item.domain)).size },
      commands: manifests.map((manifest) => ({ name: manifest.name, domain: manifest.domain, owner: manifest.owner, risk: manifest.risk })),
      diagnostics,
      note: 'Pemeriksaan lokal manifest dan registry; tidak menguji kredensial, koneksi provider, atau kesiapan layanan eksternal.',
    };
    if (flagBool(args, 'json')) printJson(report);
    else {
      console.log(`Registry sehat: ${report.ok ? 'ya' : 'tidak'}`);
      console.log(`Command terdaftar: ${report.registry.commandCount}; domain: ${report.registry.domainCount}`);
      if (diagnostics.length) for (const item of diagnostics) console.error(`${item.command}: ${item.message}`);
      else console.log('Semua manifest command lolos validasi.');
      console.log(report.note);
    }
    return report.ok ? 0 : 1;
  }
  if (command === 'command:list') {
    const manifests = createCliCommandRegistry().list();
    if (args.flags.names === true) {
      const names = [...new Set([...manifests.map((manifest) => manifest.name), 'command:list', 'command:search', 'command:doctor', 'command:info', 'command:validate', 'command:plan', 'command:run', 'completion', 'version', 'help'])].sort();
      console.log(names.join('\n'));
    } else if (flagBool(args, 'json')) printJson(manifests);
    else for (const manifest of manifests) console.log(`${manifest.name.padEnd(20)} ${manifest.description}`);
    return 0;
  }
  if (command === 'command:info' || command === 'command:validate' || command === 'command:plan' || command === 'command:run') {
    const target = args.positionals[0];
    if (!target) { console.error(`Penggunaan: quora ${command} <nama> [--input <json>]`); return 1; }
    const registry = createCliCommandRegistry();
    const registered = registry.resolve(target);
    if (!registered) { console.error(`Command tidak tersedia: ${target}. Gunakan quora command:list.`); return 1; }
    if (command === 'command:info') {
      if (flagBool(args, 'json')) printJson(registered.manifest);
      else console.log(`${registered.manifest.name} — ${registered.manifest.description}\nDomain: ${registered.manifest.domain}\nOwner: ${registered.manifest.owner}\nRisk: ${registered.manifest.risk}\nInput schema: ${JSON.stringify(registered.manifest.input)}`);
      return 0;
    }
    const executor = createCliExecutor();
    let input: Record<string, JsonValue>;
    try { input = parseCommandInput(args); }
    catch (error) { console.error(error instanceof Error ? error.message : String(error)); return 1; }
    if (command === 'command:validate') {
      try {
        const plan = executor.plan(target, input);
        printJson({ valid: true, command: plan.commandName, input });
        return 0;
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        if (flagBool(args, 'json')) printJson({ valid: false, command: target, error: message });
        else console.error(`Input command tidak valid: ${message}`);
        return 1;
      }
    }
    if (command === 'command:plan' || flagBool(args, 'dry-run')) {
      const result = await executor.execute(target, input, { dryRun: true, policy: { authorize: () => true } });
      printJson(result);
      return result.ok ? 0 : 1;
    }
    const result = await executor.execute(target, input, {
      actor: process.env.USER ?? process.env.USERNAME ?? 'local-user',
      policy: {
        authorize: () => true,
        approve: () => flagBool(args, 'approve'),
        audit: (event) => { if (process.env.QUORAVEL_COMMAND_AUDIT === '1') console.error(JSON.stringify(event)); },
      },
    });
    if (flagBool(args, 'json')) printJson(result);
    else if (result.message) console.log(result.message);
    return result.ok ? 0 : 1;
  }

  // Backward-compatible direct commands are routed through the same registry/executor.
  const registry = createCliCommandRegistry();
  const executor = createCliExecutor();
  if (registry.resolve(command)) {
    let input: Record<string, JsonValue> = {};
    if (command === 'new') input = { name: args.positionals[0] ?? '' };
    if (command === 'dev') {
      const port = args.flags.port;
      if (typeof port === 'string' && /^\d+$/.test(port)) input = { port: Number(port) };
    }
    const result = await executor.execute(command, input, {
      actor: process.env.USER ?? process.env.USERNAME ?? 'local-user',
      policy: {
        authorize: () => true,
        // Existing direct command invocation is explicit user intent; only rollback needs a second confirmation.
        approve: () => command !== 'migrate:rollback' || flagBool(args, 'approve'),
      },
    });
    if (!result.ok && result.message) console.error(result.message);
    return result.ok ? 0 : 1;
  }

  console.error(`Perintah tidak dikenal: "${command}".`);
  printHelp();
  return 1;
}

export { parseArgs } from './args.js';
export type { ParsedArgs } from './args.js';
export type { QuoravelConfig } from './config.js';
export { createCliCommandRegistry, createCliExecutor } from './ucs.js';
