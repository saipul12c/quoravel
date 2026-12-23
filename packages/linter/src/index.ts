/**
 * @quoravel/linter
 *
 * Framework-specific linting: small rules run against source files
 * with severity levels and formatted diagnostics.
 */

export type LintSeverity = 'error' | 'warning' | 'info';

export interface LintInput {
  /** File path, used to decide which rules apply. */
  path: string;
  source: string;
}

export interface LintDiagnostic {
  rule: string;
  severity: LintSeverity;
  message: string;
  /** 1-based line number. */
  line: number;
  /** 1-based column number. */
  column: number;
}

export interface LintFinding {
  message: string;
  line: number;
  column: number;
}

export interface LintRule {
  name: string;
  severity: LintSeverity;
  /** File extensions the rule applies to; empty or omitted means all files. */
  extensions?: string[];
  check(input: LintInput): LintFinding[];
}

interface LineMatch {
  line: number;
  column: number;
}

function findPattern(source: string, pattern: RegExp): LineMatch[] {
  const matches: LineMatch[] = [];
  const lines = source.split('\n');
  const flags = pattern.flags.includes('g') ? pattern.flags : `${pattern.flags}g`;
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index] ?? '';
    const scanner = new RegExp(pattern.source, flags);
    let match = scanner.exec(line);
    while (match) {
      matches.push({ line: index + 1, column: match.index + 1 });
      if ((match[0] ?? '').length === 0) scanner.lastIndex += 1;
      match = scanner.exec(line);
    }
  }
  return matches;
}

export const noDebuggerRule: LintRule = {
  name: 'no-debugger',
  severity: 'error',
  check: ({ source }) =>
    findPattern(source, /\bdebugger\b/).map((match) => ({
      message: 'Pernyataan debugger harus dihapus sebelum rilis.',
      line: match.line,
      column: match.column,
    })),
};

export const noConsoleRule: LintRule = {
  name: 'no-console',
  severity: 'warning',
  check: ({ source }) =>
    findPattern(source, /\bconsole\.(log|debug|info)\b/).map((match) => ({
      message: 'Hindari console di kode aplikasi; gunakan logger Quoravel.',
      line: match.line,
      column: match.column,
    })),
};

export const componentFileNamingRule: LintRule = {
  name: 'component-file-naming',
  severity: 'warning',
  extensions: ['.tsx', '.vue'],
  check: ({ path, source }) => {
    const base = path.split('/').pop() ?? path;
    const name = base.replace(/\.[^.]+$/, '');
    if (/^[A-Z][A-Za-z0-9]*$/.test(name)) return [];
    const firstContent = source.split('\n').findIndex((line) => line.trim().length > 0);
    return [
      {
        message: `Komponen "${name}" sebaiknya memakai PascalCase.`,
        line: Math.max(firstContent + 1, 1),
        column: 1,
      },
    ];
  },
};

export const noInlineStyleRule: LintRule = {
  name: 'no-inline-style',
  severity: 'info',
  extensions: ['.tsx', '.vue'],
  check: ({ source }) =>
    findPattern(source, /\bstyle=\{/).map((match) => ({
      message: 'Pertimbangkan kelas atau token desain Quoravel daripada style inline.',
      line: match.line,
      column: match.column,
    })),
};

export const defaultRules: LintRule[] = [noDebuggerRule, noConsoleRule, componentFileNamingRule, noInlineStyleRule];

export class Linter {
  private readonly rules: LintRule[] = [];

  constructor(rules: LintRule[] = []) {
    for (const rule of rules) this.use(rule);
  }

  use(rule: LintRule): this {
    this.rules.push(rule);
    return this;
  }

  lint(input: LintInput): LintDiagnostic[] {
    const diagnostics: LintDiagnostic[] = [];
    for (const rule of this.rules) {
      const extensions = rule.extensions;
      const applies = !extensions || extensions.length === 0 || extensions.some((extension) => input.path.endsWith(extension));
      if (!applies) continue;
      for (const finding of rule.check(input)) {
        diagnostics.push({ rule: rule.name, severity: rule.severity, ...finding });
      }
    }
    return diagnostics.sort((a, b) => a.line - b.line || a.column - b.column);
  }

  hasErrors(input: LintInput): boolean {
    return this.lint(input).some((diagnostic) => diagnostic.severity === 'error');
  }
}

export function createLinter(rules: LintRule[] = defaultRules): Linter {
  return new Linter(rules);
}

export function formatDiagnostics(diagnostics: LintDiagnostic[]): string {
  return diagnostics
    .map((diagnostic) => `${diagnostic.line}:${diagnostic.column} ${diagnostic.severity} ${diagnostic.rule} ${diagnostic.message}`)
    .join('\n');
}
