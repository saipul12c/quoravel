/**
 * Minimal isomorphic validation library (decision for OQ-09 kept internal:
 * zero dependencies, small enough for the 12 KB UI/client budget and shared
 * by client and server).
 */

export type ParseResult<T> = { ok: true; value: T } | { ok: false; fields: Record<string, string[]> };

export type FieldErrors = Record<string, string[]>;

export interface Schema<T> {
  readonly _output?: T;
  parse(input: unknown): ParseResult<T>;
  /** @internal */
  _parse(input: unknown, path: string, errors: FieldErrors): T | undefined;
  optional(): Schema<T | undefined>;
  nullable(): Schema<T | null>;
  default(value: T): Schema<T>;
}

export type Infer<S> = S extends Schema<infer T> ? T : never;

function addError(errors: FieldErrors, path: string, message: string): void {
  const key = path || '_';
  (errors[key] ??= []).push(message);
}

abstract class BaseSchema<T> implements Schema<T> {
  declare readonly _output?: T;

  abstract _parse(input: unknown, path: string, errors: FieldErrors): T | undefined;

  parse(input: unknown): ParseResult<T> {
    const errors: FieldErrors = {};
    const value = this._parse(input, '', errors);
    if (Object.keys(errors).length > 0) return { ok: false, fields: errors };
    return { ok: true, value: value as T };
  }

  optional(): Schema<T | undefined> {
    return new OptionalSchema(this);
  }

  nullable(): Schema<T | null> {
    return new NullableSchema(this);
  }

  default(value: T): Schema<T> {
    return new DefaultSchema(this, value);
  }
}

export interface StringOptions {
  min?: number;
  max?: number;
  email?: boolean;
  url?: boolean;
  regex?: RegExp;
  trim?: boolean;
}

export class StringSchema extends BaseSchema<string> {
  constructor(private readonly options: StringOptions = {}) {
    super();
  }

  _parse(input: unknown, path: string, errors: FieldErrors): string | undefined {
    if (typeof input !== 'string') {
      addError(errors, path, 'Harus berupa teks.');
      return undefined;
    }
    const value = this.options.trim ? input.trim() : input;
    if (this.options.min !== undefined && value.length < this.options.min) {
      addError(errors, path, `Minimal ${this.options.min} karakter.`);
    }
    if (this.options.max !== undefined && value.length > this.options.max) {
      addError(errors, path, `Maksimal ${this.options.max} karakter.`);
    }
    if (this.options.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) {
      addError(errors, path, 'Format email tidak valid.');
    }
    if (this.options.url) {
      try {
        new URL(value);
      } catch {
        addError(errors, path, 'Format URL tidak valid.');
      }
    }
    if (this.options.regex && !this.options.regex.test(value)) {
      addError(errors, path, 'Format tidak valid.');
    }
    return value;
  }
}

export interface NumberOptions {
  min?: number;
  max?: number;
  int?: boolean;
}

export class NumberSchema extends BaseSchema<number> {
  constructor(private readonly options: NumberOptions = {}) {
    super();
  }

  _parse(input: unknown, path: string, errors: FieldErrors): number | undefined {
    if (typeof input !== 'number' || Number.isNaN(input) || !Number.isFinite(input)) {
      addError(errors, path, 'Harus berupa angka.');
      return undefined;
    }
    if (this.options.int && !Number.isInteger(input)) addError(errors, path, 'Harus bilangan bulat.');
    if (this.options.min !== undefined && input < this.options.min) {
      addError(errors, path, `Minimal ${this.options.min}.`);
    }
    if (this.options.max !== undefined && input > this.options.max) {
      addError(errors, path, `Maksimal ${this.options.max}.`);
    }
    return input;
  }
}

export class BooleanSchema extends BaseSchema<boolean> {
  _parse(input: unknown, path: string, errors: FieldErrors): boolean | undefined {
    if (typeof input !== 'boolean') {
      addError(errors, path, 'Harus berupa boolean.');
      return undefined;
    }
    return input;
  }
}

export class LiteralSchema<T extends string | number | boolean> extends BaseSchema<T> {
  constructor(private readonly expected: T) {
    super();
  }

  _parse(input: unknown, path: string, errors: FieldErrors): T | undefined {
    if (input !== this.expected) {
      addError(errors, path, `Harus bernilai ${JSON.stringify(this.expected)}.`);
      return undefined;
    }
    return this.expected;
  }
}

export class EnumSchema<T extends string> extends BaseSchema<T> {
  constructor(private readonly values: readonly T[]) {
    super();
  }

  _parse(input: unknown, path: string, errors: FieldErrors): T | undefined {
    if (typeof input !== 'string' || !this.values.includes(input as T)) {
      addError(errors, path, `Harus salah satu dari: ${this.values.join(', ')}.`);
      return undefined;
    }
    return input as T;
  }
}

export type ObjectShape = Record<string, Schema<unknown>>;
export type InferObject<S extends ObjectShape> = { [K in keyof S]: Infer<S[K]> };

export class ObjectSchema<S extends ObjectShape> extends BaseSchema<InferObject<S>> {
  constructor(private readonly shape: S) {
    super();
  }

  _parse(input: unknown, path: string, errors: FieldErrors): InferObject<S> | undefined {
    if (typeof input !== 'object' || input === null || Array.isArray(input)) {
      addError(errors, path, 'Harus berupa objek.');
      return undefined;
    }
    const source = input as Record<string, unknown>;
    const result: Record<string, unknown> = {};
    for (const [key, schema] of Object.entries(this.shape)) {
      const value = schema._parse(source[key], path ? `${path}.${key}` : key, errors);
      if (value !== undefined) result[key] = value;
    }
    return result as InferObject<S>;
  }
}

export class ArraySchema<T> extends BaseSchema<T[]> {
  constructor(
    private readonly item: Schema<T>,
    private readonly options: { min?: number; max?: number } = {},
  ) {
    super();
  }

  _parse(input: unknown, path: string, errors: FieldErrors): T[] | undefined {
    if (!Array.isArray(input)) {
      addError(errors, path, 'Harus berupa array.');
      return undefined;
    }
    if (this.options.min !== undefined && input.length < this.options.min) {
      addError(errors, path, `Minimal ${this.options.min} item.`);
    }
    if (this.options.max !== undefined && input.length > this.options.max) {
      addError(errors, path, `Maksimal ${this.options.max} item.`);
    }
    const result: T[] = [];
    input.forEach((item, index) => {
      const value = this.item._parse(item, path ? `${path}.${index}` : String(index), errors);
      if (value !== undefined) result.push(value);
    });
    return result;
  }
}

export class UnionSchema extends BaseSchema<unknown> {
  constructor(private readonly options: readonly Schema<unknown>[]) {
    super();
  }

  _parse(input: unknown, path: string, errors: FieldErrors): unknown {
    for (const option of this.options) {
      const local: FieldErrors = {};
      const value = option._parse(input, path, local);
      if (Object.keys(local).length === 0) return value;
    }
    addError(errors, path, 'Nilai tidak cocok dengan tipe yang diizinkan.');
    return undefined;
  }
}

class OptionalSchema<T> extends BaseSchema<T | undefined> {
  constructor(private readonly inner: Schema<T>) {
    super();
  }

  _parse(input: unknown, path: string, errors: FieldErrors): T | undefined {
    if (input === undefined) return undefined;
    return this.inner._parse(input, path, errors);
  }
}

class NullableSchema<T> extends BaseSchema<T | null> {
  constructor(private readonly inner: Schema<T>) {
    super();
  }

  _parse(input: unknown, path: string, errors: FieldErrors): T | null | undefined {
    if (input === null) return null;
    return this.inner._parse(input, path, errors);
  }
}

class DefaultSchema<T> extends BaseSchema<T> {
  constructor(
    private readonly inner: Schema<T>,
    private readonly fallback: T,
  ) {
    super();
  }

  _parse(input: unknown, path: string, errors: FieldErrors): T | undefined {
    if (input === undefined) return this.fallback;
    return this.inner._parse(input, path, errors);
  }
}

class AnySchema extends BaseSchema<unknown> {
  _parse(input: unknown): unknown {
    return input;
  }
}

/** Schema builder namespace. */
export const v = {
  string: (options?: StringOptions) => new StringSchema(options),
  number: (options?: NumberOptions) => new NumberSchema(options),
  boolean: () => new BooleanSchema(),
  literal: <T extends string | number | boolean>(value: T) => new LiteralSchema(value),
  enum: <T extends string>(values: readonly T[]) => new EnumSchema(values),
  object: <S extends ObjectShape>(shape: S) => new ObjectSchema(shape),
  array: <T>(item: Schema<T>, options?: { min?: number; max?: number }) => new ArraySchema(item, options),
  union: <S extends readonly Schema<unknown>[]>(options: S) =>
    new UnionSchema(options) as Schema<Infer<S[number]>>,
  any: () => new AnySchema(),
  optional: <T>(schema: Schema<T>) => schema.optional(),
  nullable: <T>(schema: Schema<T>) => schema.nullable(),
} as const;
