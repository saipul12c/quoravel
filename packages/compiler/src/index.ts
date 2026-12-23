/**
 * @quoravel/compiler
 *
 * Compilation utilities: a tiny expression compiler made of a
 * tokenizer, a recursive-descent parser and a diagnostic bag.
 */

export type TokenKind = 'number' | 'identifier' | 'operator' | 'paren' | 'eof';

export interface Token {
  kind: TokenKind;
  value: string;
  position: number;
}

export interface Diagnostic {
  severity: 'error' | 'warning';
  message: string;
  position: number;
}

export type ExpressionNode =
  | { kind: 'number'; value: number }
  | { kind: 'identifier'; name: string }
  | { kind: 'binary'; operator: '+' | '-' | '*' | '/'; left: ExpressionNode; right: ExpressionNode };

export interface CompileResult {
  ast: ExpressionNode | null;
  diagnostics: Diagnostic[];
}

const PRECEDENCE: Record<string, number> = { '+': 1, '-': 1, '*': 2, '/': 2 };

function isBinaryOperator(value: string): value is '+' | '-' | '*' | '/' {
  return value === '+' || value === '-' || value === '*' || value === '/';
}

export function tokenize(source: string): Token[] {
  const tokens: Token[] = [];
  let index = 0;
  while (index < source.length) {
    const char = source[index] ?? '';
    if (/\s/.test(char)) {
      index += 1;
      continue;
    }
    if (/[0-9]/.test(char)) {
      let end = index;
      while (end < source.length && /[0-9.]/.test(source[end] ?? '')) end += 1;
      tokens.push({ kind: 'number', value: source.slice(index, end), position: index });
      index = end;
      continue;
    }
    if (/[A-Za-z_]/.test(char)) {
      let end = index;
      while (end < source.length && /[A-Za-z0-9_]/.test(source[end] ?? '')) end += 1;
      tokens.push({ kind: 'identifier', value: source.slice(index, end), position: index });
      index = end;
      continue;
    }
    if (isBinaryOperator(char)) {
      tokens.push({ kind: 'operator', value: char, position: index });
      index += 1;
      continue;
    }
    // Parentheses and anything unknown; the parser reports the latter.
    tokens.push({ kind: char === '(' || char === ')' ? 'paren' : 'operator', value: char, position: index });
    index += 1;
  }
  tokens.push({ kind: 'eof', value: '', position: source.length });
  return tokens;
}

class Parser {
  private index = 0;
  private readonly diagnostics: Diagnostic[] = [];
  private readonly tokens: Token[];

  constructor(tokens: Token[]) {
    this.tokens = tokens;
  }

  parse(): CompileResult {
    const ast = this.parseBinary(0);
    const trailing = this.peek();
    if (trailing.kind !== 'eof') {
      this.report(`Token tidak terduga: "${trailing.value}"`, trailing.position);
    }
    return { ast: this.diagnostics.length > 0 ? null : ast, diagnostics: this.diagnostics };
  }

  private parseBinary(minPrecedence: number): ExpressionNode | null {
    let left = this.parsePrimary();
    while (left) {
      const token = this.peek();
      if (token.kind !== 'operator' || !isBinaryOperator(token.value)) break;
      const precedence = PRECEDENCE[token.value] ?? -1;
      if (precedence < minPrecedence) break;
      this.advance();
      const right = this.parseBinary(precedence + 1);
      if (!right) {
        this.report('Ekspresi di kanan operator tidak lengkap.', token.position);
        break;
      }
      left = { kind: 'binary', operator: token.value, left, right };
    }
    return left;
  }

  private parsePrimary(): ExpressionNode | null {
    const token = this.advance();
    if (token.kind === 'number') {
      const value = Number(token.value);
      if (Number.isNaN(value)) {
        this.report(`Angka tidak valid: "${token.value}"`, token.position);
        return null;
      }
      return { kind: 'number', value };
    }
    if (token.kind === 'identifier') return { kind: 'identifier', name: token.value };
    if (token.kind === 'paren' && token.value === '(') {
      const inner = this.parseBinary(0);
      const closing = this.advance();
      if (closing.kind !== 'paren' || closing.value !== ')') {
        this.report('Tanda tutup ")" tidak ditemukan.', closing.position);
      }
      return inner;
    }
    this.report(`Token tidak terduga: "${token.value}"`, token.position);
    return null;
  }

  private peek(): Token {
    return this.tokens[this.index] ?? { kind: 'eof', value: '', position: 0 };
  }

  private advance(): Token {
    const token = this.peek();
    if (this.index < this.tokens.length) this.index += 1;
    return token;
  }

  private report(message: string, position: number): void {
    this.diagnostics.push({ severity: 'error', message, position });
  }
}

export function compile(source: string): CompileResult {
  return new Parser(tokenize(source)).parse();
}

export function evaluate(node: ExpressionNode, scope: Record<string, number> = {}): number {
  if (node.kind === 'number') return node.value;
  if (node.kind === 'identifier') {
    const value = scope[node.name];
    if (value === undefined) throw new Error(`Identifier "${node.name}" tidak dikenal.`);
    return value;
  }
  const left = evaluate(node.left, scope);
  const right = evaluate(node.right, scope);
  if (node.operator === '+') return left + right;
  if (node.operator === '-') return left - right;
  if (node.operator === '*') return left * right;
  if (right === 0) throw new Error('Pembagian dengan nol.');
  return left / right;
}

export function formatDiagnostics(diagnostics: Diagnostic[]): string {
  return diagnostics
    .map((diagnostic) => `${diagnostic.severity}@${diagnostic.position}: ${diagnostic.message}`)
    .join('\n');
}
