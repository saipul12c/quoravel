import { CommandExecutor, CommandRegistry } from '@quoravel/command-system';
import type { CommandManifest, JsonSchema, JsonValue } from '@quoravel/command-system';
import { newCommand } from './commands/new.js';
import { devCommand } from './commands/dev.js';
import { buildCommand } from './commands/build.js';
import { migrateCommand } from './commands/migrate.js';
import type { ParsedArgs } from './args.js';

const emptyInput: JsonSchema = { type: 'object', additionalProperties: false };
const stringInput: JsonSchema = { type: 'object', properties: { name: { type: 'string', minLength: 1 } }, required: ['name'], additionalProperties: false };
const portInput: JsonSchema = { type: 'object', properties: { port: { type: 'integer', minimum: 1, maximum: 65535 } }, additionalProperties: false };

export function createCliCommandRegistry(): CommandRegistry {
  const registry = new CommandRegistry();
  const register = (manifest: CommandManifest, handler: (input: Record<string, JsonValue>) => Promise<number> | number): void => {
    registry.register(manifest, async (input) => {
      const code = await handler(input);
      return code === 0 ? { ok: true, data: { exitCode: code } } : { ok: false, code: 'COMMAND_FAILED', message: `Command berhenti dengan exit code ${code}.` };
    });
  };
  register({ id: 'quoravel.cli.new', name: 'new', version: '1.0.0', description: 'Buat proyek Quoravel dari starter.', domain: 'project', owner: '@quoravel/cli', input: stringInput, risk: 'write', idempotent: false }, (input) => newCommand({ command: 'new', positionals: [String(input.name)], flags: {} }));
  register({ id: 'quoravel.cli.dev', name: 'dev', version: '1.0.0', description: 'Jalankan development server.', domain: 'development', owner: '@quoravel/cli', input: portInput, risk: 'write', idempotent: true }, (input) => devCommand({ command: 'dev', positionals: [], flags: typeof input.port === 'number' ? { port: String(input.port) } : {} }));
  register({ id: 'quoravel.cli.build', name: 'build', version: '1.0.0', description: 'Bangun artefak produksi.', domain: 'build', owner: '@quoravel/cli', input: emptyInput, risk: 'write', idempotent: true }, () => buildCommand());
  register({ id: 'quoravel.cli.migrate', name: 'migrate', version: '1.0.0', description: 'Jalankan migrasi database.', domain: 'database', owner: '@quoravel/cli', input: emptyInput, risk: 'write', idempotent: false }, () => migrateCommand(false));
  register({ id: 'quoravel.cli.migrate-rollback', name: 'migrate:rollback', version: '1.0.0', description: 'Batalkan batch migrasi terakhir.', domain: 'database', owner: '@quoravel/cli', input: emptyInput, risk: 'destructive', idempotent: false, approvalRequired: true }, () => migrateCommand(true));
  return registry;
}

export function createCliExecutor(): CommandExecutor {
  return new CommandExecutor(createCliCommandRegistry());
}

export function parseCommandInput(args: ParsedArgs): Record<string, JsonValue> {
  if (!args || typeof args !== 'object' || !args.flags || typeof args.flags !== 'object' || Array.isArray(args.flags) ||
      !Array.isArray(args.positionals) || args.positionals.some((item) => typeof item !== 'string')) {
    throw new TypeError('Argumen command tidak valid.');
  }
  const raw = args.flags.input;
  if (typeof raw === 'string') {
    let parsed: unknown;
    try { parsed = JSON.parse(raw); }
    catch { throw new Error('--input harus berisi JSON yang valid.'); }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed) || Object.getPrototypeOf(parsed) !== Object.prototype) throw new Error('--input harus berupa JSON object.');
    return parsed as Record<string, JsonValue>;
  }
  const command = args.positionals[0];
  if (command === 'new') return { name: args.positionals[1] ?? '' };
  if (command === 'dev') {
    const port = args.flags.port;
    return typeof port === 'string' && /^\d+$/.test(port) ? { port: Number(port) } : {};
  }
  return {};
}


/** Search only executable manifests registered in the supplied CLI registry. */
export function searchCliCommands(registry: CommandRegistry, query: string): ReadonlyArray<Readonly<CommandManifest>> {
  if (!(registry instanceof CommandRegistry)) throw new TypeError('Registry command tidak valid.');
  if (typeof query !== 'string') throw new TypeError('Query pencarian harus berupa string.');
  const normalized = query.trim().toLocaleLowerCase();
  if (!normalized) return [];
  return registry.list().filter((manifest) =>
    [manifest.name, manifest.description, manifest.domain, ...(manifest.tags ?? [])]
      .some((field) => field.toLocaleLowerCase().includes(normalized)),
  );
}
