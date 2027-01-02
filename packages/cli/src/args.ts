export interface ParsedArgs {
  command?: string;
  positionals: string[];
  flags: Record<string, string | boolean>;
}

/** Small `--flag value` / `--flag=value` / `-f` parser (no dependencies). */
export function parseArgs(argv: string[]): ParsedArgs {
  if (!Array.isArray(argv) || argv.some((arg) => typeof arg !== 'string')) throw new TypeError('Argumen CLI harus berupa array string.');
  const flags: Record<string, string | boolean> = Object.create(null) as Record<string, string | boolean>;
  const positionals: string[] = [];

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]!;

    if (arg === '--') {
      positionals.push(...argv.slice(i + 1));
      break;
    }

    if (arg.startsWith('--')) {
      const eq = arg.indexOf('=');
      const key = eq >= 0 ? arg.slice(2, eq) : arg.slice(2);
      if (!/^[a-z][a-z0-9-]*$/.test(key) || ['__proto__', 'constructor', 'prototype'].includes(key)) throw new TypeError(`Nama flag panjang tidak valid atau dicadangkan: ${key || '(kosong)'}.`);
      if (eq >= 0) {
        flags[key] = arg.slice(eq + 1);
      } else if (argv[i + 1] !== undefined && !argv[i + 1]!.startsWith('-')) {
        flags[key] = argv[++i]!;
      } else {
        flags[key] = true;
      }
      continue;
    }

    if (arg.startsWith('-') && arg.length > 1) {
      if (!/^[A-Za-z]$/.test(arg.slice(1))) throw new TypeError(`Flag pendek tidak valid: ${arg}.`);
      flags[arg.slice(1)] = true;
      continue;
    }

    positionals.push(arg);
  }

  return {
    ...(positionals.length > 0 ? { command: positionals[0] } : {}),
    positionals: positionals.slice(1),
    flags,
  };
}

export function flagString(args: ParsedArgs, ...names: string[]): string | undefined {
  for (const name of names) {
    const value = args.flags[name];
    if (typeof value === 'string') return value;
  }
  return undefined;
}

export function flagBool(args: ParsedArgs, ...names: string[]): boolean {
  return names.some((name) => args.flags[name] === true || args.flags[name] === 'true');
}
