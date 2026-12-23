/**
 * @quoravel/codegen
 *
 * Code generation helpers: describe a model once, then emit
 * TypeScript interfaces, type aliases and string unions from it.
 */

export type FieldType = 'string' | 'number' | 'boolean' | 'unknown' | 'string[]' | 'number[]';

export interface FieldSpec {
  name: string;
  type: FieldType;
  /** Emit the field as optional (`name?:`). */
  optional?: boolean;
  /** JSDoc line placed above the field. */
  doc?: string;
}

export interface ModelSpec {
  name: string;
  fields: FieldSpec[];
  /** Prepend `export` to the declaration. Default `true`. */
  exported?: boolean;
}

export interface CodegenOptions {
  /** Indentation string. Default two spaces. */
  indent?: string;
  /** Quote style for generated string literals. Default `'`. */
  quote?: "'" | '"';
}

export interface GeneratedFile {
  path: string;
  content: string;
}

const DEFAULT_INDENT = '  ';

/** Accumulates indented lines of generated code. */
export class CodeBuilder {
  private readonly lines: string[] = [];
  private readonly indent: string;
  private depth = 0;

  constructor(indent: string = DEFAULT_INDENT) {
    this.indent = indent;
  }

  line(text = ''): this {
    this.lines.push(text.length > 0 ? `${this.indent.repeat(this.depth)}${text}` : '');
    return this;
  }

  block(header: string, body: (builder: CodeBuilder) => void): this {
    this.line(`${header} {`);
    this.depth += 1;
    body(this);
    this.depth -= 1;
    this.line('}');
    return this;
  }

  toString(): string {
    return `${this.lines.join('\n')}\n`;
  }
}

export function generateInterface(spec: ModelSpec, options: CodegenOptions = {}): string {
  const builder = new CodeBuilder(options.indent);
  const keyword = spec.exported === false ? 'interface' : 'export interface';
  builder.block(`${keyword} ${spec.name}`, (block) => {
    for (const field of spec.fields) {
      if (field.doc) block.line(`/** ${field.doc} */`);
      block.line(`${field.name}${field.optional ? '?' : ''}: ${field.type};`);
    }
  });
  return builder.toString();
}

export function generateTypeAlias(name: string, fields: FieldSpec[], options: CodegenOptions = {}): string {
  const indent = options.indent ?? DEFAULT_INDENT;
  const members = fields.map((field) => `${indent}${field.name}${field.optional ? '?' : ''}: ${field.type};`);
  return `export type ${name} = {\n${members.join('\n')}\n};\n`;
}

export function generateUnion(name: string, values: string[], options: CodegenOptions = {}): string {
  const quote = options.quote ?? "'";
  const union = values.map((value) => `${quote}${value}${quote}`).join(' | ');
  return `export type ${name} = ${union.length > 0 ? union : 'never'};\n`;
}

export function generateFiles(models: ModelSpec[], options: CodegenOptions = {}): GeneratedFile[] {
  return models.map((model) => ({
    path: `${model.name}.ts`,
    content: generateInterface(model, options),
  }));
}
