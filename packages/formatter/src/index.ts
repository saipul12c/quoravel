/**
 * @quoravel/formatter
 *
 * Code formatting: line-ending normalisation, brace-based
 * indentation and blank line cleanup driven by one options object.
 */

export interface FormatOptions {
  /** Spaces per indentation level. Ignored when `useTabs` is true. Default `2`. */
  indentSize?: number;
  /** Indent with tab characters instead of spaces. Default `false`. */
  useTabs?: boolean;
  /** Preferred line ending. Default `\n`. */
  endOfLine?: '\n' | '\r\n';
  /** Trim trailing whitespace on every line. Default `true`. */
  trimTrailingWhitespace?: boolean;
  /** Maximum number of consecutive blank lines. Default `1`. */
  maxBlankLines?: number;
  /** Ensure the file ends with exactly one newline. Default `true`. */
  finalNewline?: boolean;
}

export interface FormatResult {
  code: string;
  /** Number of lines that were rewritten. */
  changedLines: number;
}

export const defaultFormatOptions: Required<FormatOptions> = {
  indentSize: 2,
  useTabs: false,
  endOfLine: '\n',
  trimTrailingWhitespace: true,
  maxBlankLines: 1,
  finalNewline: true,
};

function resolveOptions(options: FormatOptions): Required<FormatOptions> {
  return {
    indentSize: options.indentSize ?? defaultFormatOptions.indentSize,
    useTabs: options.useTabs ?? defaultFormatOptions.useTabs,
    endOfLine: options.endOfLine ?? defaultFormatOptions.endOfLine,
    trimTrailingWhitespace: options.trimTrailingWhitespace ?? defaultFormatOptions.trimTrailingWhitespace,
    maxBlankLines: options.maxBlankLines ?? defaultFormatOptions.maxBlankLines,
    finalNewline: options.finalNewline ?? defaultFormatOptions.finalNewline,
  };
}

export function normalizeLineEndings(code: string, endOfLine: '\n' | '\r\n' = '\n'): string {
  const unix = code.replace(/\r\n?/g, '\n');
  return endOfLine === '\n' ? unix : unix.replace(/\n/g, endOfLine);
}

function netOpeners(line: string): number {
  let net = 0;
  for (const char of line) {
    if (char === '{' || char === '(' || char === '[') net += 1;
    else if (char === '}' || char === ')' || char === ']') net -= 1;
  }
  return net;
}

/**
 * Re-indents code based on brace depth. This is a lightweight
 * formatter, not a parser: braces inside strings are counted too.
 */
export function reindent(code: string, options: FormatOptions = {}): string {
  const resolved = resolveOptions(options);
  const unit = resolved.useTabs ? '\t' : ' '.repeat(resolved.indentSize);
  let depth = 0;
  return code
    .split('\n')
    .map((raw) => {
      const line = raw.trim();
      if (line.length === 0) return '';
      const startsWithCloser = /^[)\]}]/.test(line);
      const indent = Math.max(depth - (startsWithCloser ? 1 : 0), 0);
      depth = Math.max(depth + netOpeners(line), 0);
      return `${unit.repeat(indent)}${line}`;
    })
    .join('\n');
}

/** Formats source text and reports how many lines changed. */
export function format(code: string, options: FormatOptions = {}): FormatResult {
  const resolved = resolveOptions(options);
  const original = normalizeLineEndings(code, '\n');
  let lines = reindent(original, resolved).split('\n');
  if (resolved.trimTrailingWhitespace) lines = lines.map((line) => line.replace(/[ \t]+$/, ''));
  const collapsed: string[] = [];
  let blanks = 0;
  for (const line of lines) {
    if (line.trim().length === 0) {
      blanks += 1;
      if (blanks > resolved.maxBlankLines) continue;
      collapsed.push('');
    } else {
      blanks = 0;
      collapsed.push(line);
    }
  }
  let output = collapsed.join('\n').replace(/\n+$/, '');
  if (resolved.finalNewline) output = `${output}\n`;
  const formatted = normalizeLineEndings(output, resolved.endOfLine);
  const before = original.split('\n');
  const after = formatted.split('\n');
  const length = Math.max(before.length, after.length);
  let changedLines = 0;
  for (let index = 0; index < length; index += 1) {
    if ((before[index] ?? '') !== (after[index] ?? '')) changedLines += 1;
  }
  return { code: formatted, changedLines };
}
