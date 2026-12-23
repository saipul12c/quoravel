/**
 * @quoravel/transform
 *
 * Code transformation utilities: compose small, pure rules that
 * rewrite source text and report what changed.
 */

export interface TransformInput {
  source: string;
  /** Path of the file being transformed. */
  path: string;
}

export interface TransformChange {
  rule: string;
  /** Number of passes that rewrote the source. */
  edits: number;
}

export interface TransformResult {
  source: string;
  changes: TransformChange[];
}

export interface TransformRule {
  name: string;
  /** Returns the rewritten source, or `null` when nothing changes. */
  apply(input: TransformInput): string | null;
}

export function defineRule(name: string, apply: (input: TransformInput) => string | null): TransformRule {
  return { name, apply };
}

/** Runs rules in order, feeding each rule the output of the previous one. */
export function applyTransforms(input: TransformInput, rules: TransformRule[]): TransformResult {
  let source = input.source;
  const changes: TransformChange[] = [];
  for (const rule of rules) {
    const next = rule.apply({ source, path: input.path });
    if (next === null || next === source) continue;
    changes.push({ rule: rule.name, edits: 1 });
    source = next;
  }
  return { source, changes };
}

export function replaceAll(search: string | RegExp, replacement: string, name = 'replace-all'): TransformRule {
  return defineRule(name, ({ source }) => {
    const next = typeof search === 'string' ? source.split(search).join(replacement) : source.replace(search, replacement);
    return next === source ? null : next;
  });
}

/** Removes `//` and block comments while leaving string literals intact. */
export function stripComments(name = 'strip-comments'): TransformRule {
  return defineRule(name, ({ source }) => {
    let output = '';
    let quote: string | null = null;
    for (let index = 0; index < source.length; index += 1) {
      const char = source[index] ?? '';
      const next = source[index + 1] ?? '';
      if (quote) {
        output += char;
        if (char === quote && source[index - 1] !== '\\') quote = null;
        continue;
      }
      if (char === '"' || char === "'" || char === '`') {
        quote = char;
        output += char;
        continue;
      }
      if (char === '/' && next === '/') {
        while (index < source.length && source[index] !== '\n') index += 1;
        output += '\n';
        continue;
      }
      if (char === '/' && next === '*') {
        index += 2;
        while (index < source.length && !(source[index] === '*' && source[index + 1] === '/')) index += 1;
        index += 1;
        continue;
      }
      output += char;
    }
    return output === source ? null : output;
  });
}

/** Trims trailing whitespace and collapses runs of blank lines. */
export function normalizeWhitespace(name = 'normalize-whitespace'): TransformRule {
  return defineRule(name, ({ source }) => {
    const next = source
      .split('\n')
      .map((line) => line.replace(/\s+$/, ''))
      .join('\n')
      .replace(/\n{3,}/g, '\n\n')
      .trimEnd();
    return next === source ? null : next;
  });
}

export function prependHeader(header: string, name = 'prepend-header'): TransformRule {
  return defineRule(name, ({ source }) =>
    source.startsWith(header) ? null : `${header.trimEnd()}\n\n${source}`,
  );
}
