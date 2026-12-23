/**
 * @quoravel/validation
 *
 * Composable, dependency-free schema validation with type inference:
 *
 * ```ts
 * const user = object({ email: string({ email: true }), age: number({ min: 0 }).optional() });
 * const parsed = user.validate(input);
 * if (!parsed.ok) return validationFailed(parsed.fields);
 * ```
 */

export interface ValidationIssue {
  path: string;
  message: string;
  code: string;
}

export type ValidationResult<T> =
  | { ok: true; value: T }
  | { ok: false; errors: ValidationIssue[]; fields: Record<string, string[]> };

/** Internal outcome used by composite schemas. */
export interface ParseOutcome<T> {
  issues: ValidationIssue[];
  value?: T;
}

export type Infer<S> = S extends Schema<infer T> ? T : never;

type Parser<T> = (input: unknown, path: string) => ParseOutcome<T>;

function issue(path: string, code: string, message: string): ValidationIssue {
  return { path, code, message };
}

/** Groups issues into `{ field: [messages] }` for form rendering. */
export function issuesToFields(issues: ValidationIssue[]): Record<string, string[]> {
  const fields: Record<string, string[]> = {};
  for (const item of issues) {
    const key = item.path || '_';
    const list = fields[key] ?? [];
    list.push(item.message);
    fields[key] = list;
  }
  return fields;
}

export class ValidationError extends Error {
  constructor(readonly issues: ValidationIssue[]) {
    super(issues[0]?.message ?? 'Input tidak valid.');
    this.name = 'ValidationError';
  }

  get fields(): Record<string, string[]> {
    return issuesToFields(this.issues);
  }
}

export class Schema<T> {
  private readonly parser: Parser<T>;

  constructor(parser: Parser<T>) {
    this.parser = parser;
  }

  /** Validates at an explicit path (used by composite schemas). */
  parseAt(input: unknown, path: string): ParseOutcome<T> {
    return this.parser(input, path);
  }

  validate(input: unknown, path = ''): ValidationResult<T> {
    const outcome = this.parser(input, path);
    if (outcome.issues.length > 0) {
      return {
        ok: false,
        errors: outcome.issues,
        fields: issuesToFields(outcome.issues),
      };
    }
    return { ok: true, value: outcome.value as T };
  }

  safeParse(input: unknown): ValidationResult<T> {
    return this.validate(input);
  }

  /** Returns the value or throws `ValidationError`. */
  parse(input: unknown): T {
    const result = this.validate(input);
    if (!result.ok) throw new ValidationError(result.errors);
    return result.value;
  }

  optional(): Schema<T | undefined> {
    return new Schema((input, path) =>
      input === undefined ? { issues: [] } : this.parser(input, path),
    );
  }

  nullable(): Schema<T | null> {
    return new Schema((input, path) =>
      input === null ? { issues: [], value: null } : this.parser(input, path),
    );
  }

  default(value: T): Schema<T> {
    return new Schema((input, path) =>
      input === undefined ? { issues: [], value } : this.parser(input, path),
    );
  }

  transform<U>(fn: (value: T) => U): Schema<U> {
    return new Schema((input, path) => {
      const outcome = this.parser(input, path);
      if (outcome.issues.length > 0) return { issues: outcome.issues };
      return { issues: [], value: fn(outcome.value as T) };
    });
  }

  refine(
    check: (value: T) => boolean,
    message = 'Nilai tidak valid.',
    code = 'custom',
  ): Schema<T> {
    return new Schema((input, path) => {
      const outcome = this.parser(input, path);
      if (outcome.issues.length > 0) return outcome;
      if (!check(outcome.value as T)) return { issues: [issue(path, code, message)] };
      return outcome;
    });
  }
}

// ---------------------------------------------------------------------------
// Primitives
// ---------------------------------------------------------------------------

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function isUrl(value: string): boolean {
  try {
    new URL(value);
    return true;
  } catch {
    return false;
  }
}

export interface StringOptions {
  min?: number;
  max?: number;
  length?: number;
  email?: boolean;
  url?: boolean;
  uuid?: boolean;
  regex?: RegExp;
  /** Custom message for `regex`. */
  message?: string;
  trim?: boolean;
  lowercase?: boolean;
  uppercase?: boolean;
  startsWith?: string;
  endsWith?: string;
  includes?: string;
  oneOf?: readonly string[];
}

export function string(options: StringOptions = {}): Schema<string> {
  return new Schema((input, path) => {
    if (typeof input !== 'string') {
      return { issues: [issue(path, 'string', 'Nilai harus berupa string.')] };
    }

    let value = input;
    if (options.trim) value = value.trim();
    if (options.lowercase) value = value.toLowerCase();
    if (options.uppercase) value = value.toUpperCase();

    const issues: ValidationIssue[] = [];
    if (options.length !== undefined && value.length !== options.length) {
      issues.push(issue(path, 'length', `Harus tepat ${options.length} karakter.`));
    }
    if (options.min !== undefined && value.length < options.min) {
      issues.push(issue(path, 'min', `Minimal ${options.min} karakter.`));
    }
    if (options.max !== undefined && value.length > options.max) {
      issues.push(issue(path, 'max', `Maksimal ${options.max} karakter.`));
    }
    if (options.email && !EMAIL.test(value)) {
      issues.push(issue(path, 'email', 'Format email tidak valid.'));
    }
    if (options.url && !isUrl(value)) {
      issues.push(issue(path, 'url', 'Format URL tidak valid.'));
    }
    if (options.uuid && !UUID.test(value)) {
      issues.push(issue(path, 'uuid', 'Format UUID tidak valid.'));
    }
    if (options.regex && !options.regex.test(value)) {
      issues.push(issue(path, 'regex', options.message ?? 'Format tidak valid.'));
    }
    if (options.startsWith && !value.startsWith(options.startsWith)) {
      issues.push(issue(path, 'startsWith', `Harus diawali "${options.startsWith}".`));
    }
    if (options.endsWith && !value.endsWith(options.endsWith)) {
      issues.push(issue(path, 'endsWith', `Harus diakhiri "${options.endsWith}".`));
    }
    if (options.includes && !value.includes(options.includes)) {
      issues.push(issue(path, 'includes', `Harus memuat "${options.includes}".`));
    }
    if (options.oneOf && !options.oneOf.includes(value)) {
      issues.push(issue(path, 'enum', `Nilai harus salah satu dari: ${options.oneOf.join(', ')}.`));
    }

    return issues.length > 0 ? { issues } : { issues: [], value };
  });
}

export interface NumberOptions {
  min?: number;
  max?: number;
  integer?: boolean;
  positive?: boolean;
  finite?: boolean;
  /** Convert numeric strings before validating. */
  coerce?: boolean;
}

export function number(options: NumberOptions = {}): Schema<number> {
  return new Schema((input, path) => {
    let candidate: unknown = input;
    if (options.coerce && typeof candidate === 'string' && candidate.trim() !== '') {
      candidate = Number(candidate);
    }

    if (typeof candidate !== 'number' || Number.isNaN(candidate)) {
      return { issues: [issue(path, 'number', 'Nilai harus berupa angka.')] };
    }

    const value = candidate;
    const issues: ValidationIssue[] = [];
    if (options.finite !== false && !Number.isFinite(value)) {
      issues.push(issue(path, 'finite', 'Angka harus bernilai hingga.'));
    }
    if (options.integer && !Number.isInteger(value)) {
      issues.push(issue(path, 'integer', 'Nilai harus bilangan bulat.'));
    }
    if (options.min !== undefined && value < options.min) {
      issues.push(issue(path, 'min', `Minimal ${options.min}.`));
    }
    if (options.max !== undefined && value > options.max) {
      issues.push(issue(path, 'max', `Maksimal ${options.max}.`));
    }
    if (options.positive && value <= 0) {
      issues.push(issue(path, 'positive', 'Nilai harus lebih besar dari 0.'));
    }

    return issues.length > 0 ? { issues } : { issues: [], value };
  });
}

export interface BooleanOptions {
  /** Accept `"true"`, `"false"`, `"1"` and `"0"`. */
  coerce?: boolean;
}

export function boolean(options: BooleanOptions = {}): Schema<boolean> {
  return new Schema((input, path) => {
    if (typeof input === 'boolean') return { issues: [], value: input };

    if (options.coerce) {
      if (input === 'true' || input === '1' || input === 1) return { issues: [], value: true };
      if (input === 'false' || input === '0' || input === 0) return { issues: [], value: false };
    }

    return { issues: [issue(path, 'boolean', 'Nilai harus berupa boolean.')] };
  });
}

export function literal<T extends string | number | boolean | null>(expected: T): Schema<T> {
  return new Schema((input, path) =>
    input === expected
      ? { issues: [], value: expected }
      : { issues: [issue(path, 'literal', `Nilai harus ${JSON.stringify(expected)}.`)] },
  );
}

export function enumOf<const T extends readonly string[]>(values: T): Schema<T[number]> {
  return new Schema((input, path) => {
    if (typeof input === 'string' && (values as readonly string[]).includes(input)) {
      return { issues: [], value: input as T[number] };
    }
    return {
      issues: [issue(path, 'enum', `Nilai harus salah satu dari: ${values.join(', ')}.`)],
    };
  });
}

export function any(): Schema<any> {
  return new Schema<any>((input) => ({ issues: [], value: input }));
}

export function unknown(): Schema<unknown> {
  return new Schema<unknown>((input) => ({ issues: [], value: input }));
}

// ---------------------------------------------------------------------------
// Collections
// ---------------------------------------------------------------------------

export interface ArrayOptions {
  min?: number;
  max?: number;
}

export function array<T>(item: Schema<T>, options: ArrayOptions = {}): Schema<T[]> {
  return new Schema((input, path) => {
    if (!Array.isArray(input)) {
      return { issues: [issue(path, 'array', 'Nilai harus berupa array.')] };
    }

    const issues: ValidationIssue[] = [];
    const value: T[] = [];

    input.forEach((entry, index) => {
      const outcome = item.parseAt(entry, path ? `${path}.${index}` : String(index));
      issues.push(...outcome.issues);
      if (outcome.issues.length === 0) value.push(outcome.value as T);
    });

    if (options.min !== undefined && input.length < options.min) {
      issues.push(issue(path, 'min', `Minimal ${options.min} item.`));
    }
    if (options.max !== undefined && input.length > options.max) {
      issues.push(issue(path, 'max', `Maksimal ${options.max} item.`));
    }

    return issues.length > 0 ? { issues } : { issues: [], value };
  });
}

export type InferShape<S extends Record<string, Schema<any>>> = {
  [K in keyof S]: S[K] extends Schema<infer T> ? T : never;
};

export interface ObjectOptions {
  /** Report keys that are not part of the shape. */
  strict?: boolean;
}

export function object<S extends Record<string, Schema<any>>>(
  shape: S,
  options: ObjectOptions = {},
): Schema<InferShape<S>> {
  return new Schema((input, path) => {
    if (input === null || typeof input !== 'object' || Array.isArray(input)) {
      return { issues: [issue(path, 'object', 'Nilai harus berupa object.')] };
    }

    const source = input as Record<string, unknown>;
    const issues: ValidationIssue[] = [];
    const value: Record<string, unknown> = {};

    for (const [key, schema] of Object.entries(shape)) {
      const childPath = path ? `${path}.${key}` : key;
      const outcome = (schema as Schema<unknown>).parseAt(source[key], childPath);
      issues.push(...outcome.issues);
      if (outcome.issues.length === 0 && (outcome.value !== undefined || Object.hasOwn(source, key))) {
        value[key] = outcome.value;
      }
    }

    if (options.strict) {
      for (const key of Object.keys(source)) {
        if (!Object.hasOwn(shape, key)) {
          issues.push(
            issue(path ? `${path}.${key}` : key, 'unknown_key', `Field "${key}" tidak dikenal.`),
          );
        }
      }
    }

    return issues.length > 0 ? { issues } : { issues: [], value: value as unknown as InferShape<S> };
  });
}

export function record<T>(valueSchema: Schema<T>): Schema<Record<string, T>> {
  return new Schema((input, path) => {
    if (input === null || typeof input !== 'object' || Array.isArray(input)) {
      return { issues: [issue(path, 'object', 'Nilai harus berupa object.')] };
    }

    const issues: ValidationIssue[] = [];
    const value: Record<string, T> = {};

    for (const [key, entry] of Object.entries(input as Record<string, unknown>)) {
      const outcome = valueSchema.parseAt(entry, path ? `${path}.${key}` : key);
      issues.push(...outcome.issues);
      if (outcome.issues.length === 0) value[key] = outcome.value as T;
    }

    return issues.length > 0 ? { issues } : { issues: [], value };
  });
}

export type InferUnion<T extends readonly Schema<any>[]> = T[number] extends Schema<infer U>
  ? U
  : never;

export function union<T extends readonly Schema<any>[]>(schemas: T): Schema<InferUnion<T>> {
  return new Schema((input, path) => {
    const issues: ValidationIssue[] = [];

    for (const schema of schemas) {
      const outcome = (schema as Schema<unknown>).parseAt(input, path);
      if (outcome.issues.length === 0) {
        return { issues: [], value: outcome.value as InferUnion<T> };
      }
      issues.push(...outcome.issues);
    }

    return {
      issues:
        issues.length > 0 ? issues : [issue(path, 'union', 'Nilai tidak cocok dengan skema apa pun.')],
    };
  });
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

export function validate<T>(schema: Schema<T>, input: unknown): ValidationResult<T> {
  return schema.validate(input);
}

/** Converts `FormData` (repeated keys become arrays) for schema validation. */
export function fromFormData(data: FormData): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  for (const [key, entry] of data.entries()) {
    const current = result[key];
    if (current === undefined) result[key] = entry;
    else if (Array.isArray(current)) current.push(entry);
    else result[key] = [current, entry];
  }
  return result;
}
