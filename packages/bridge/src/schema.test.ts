import { describe, expect, it } from 'vitest';
import { v } from './schema.js';

const userSchema = v.object({
  email: v.string({ email: true, trim: true }),
  age: v.number({ min: 0, int: true }),
  tags: v.array(v.string(), { min: 1 }).optional(),
});

describe('schema', () => {
  it('validates input and infers output types', () => {
    const result = userSchema.parse({ email: '  a@b.co ', age: 3, tags: ['x'] });
    expect(result).toEqual({ ok: true, value: { email: 'a@b.co', age: 3, tags: ['x'] } });
    if (result.ok) {
      const email: string = result.value.email;
      expect(email).toBe('a@b.co');
    }
  });

  it('collects per-field errors', () => {
    const result = userSchema.parse({ email: 'nope', age: -1, tags: [] });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.fields.email?.[0]).toMatch(/email/i);
      expect(result.fields.age?.[0]).toMatch(/Minimal/);
      expect(result.fields.tags?.[0]).toMatch(/Minimal 1/);
    }
  });

  it('reports nested object paths', () => {
    const schema = v.object({ address: v.object({ zip: v.string({ min: 5 }) }) });
    const result = schema.parse({ address: { zip: '1' } });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.fields['address.zip']).toBeDefined();
  });

  it('reports array item paths', () => {
    const result = v.array(v.number()).parse([1, 'x', 3]);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.fields['1']).toBeDefined();
  });

  it('supports optional, nullable, default, literal, enum, union, boolean and any', () => {
    expect(v.optional(v.string()).parse(undefined)).toEqual({ ok: true, value: undefined });
    expect(v.nullable(v.string()).parse(null)).toEqual({ ok: true, value: null });
    expect(v.string().default('x').parse(undefined)).toEqual({ ok: true, value: 'x' });
    expect(v.literal('a').parse('a').ok).toBe(true);
    expect(v.literal('a').parse('b').ok).toBe(false);
    expect(v.enum(['a', 'b']).parse('c').ok).toBe(false);
    expect(v.union([v.string(), v.number()]).parse(1).ok).toBe(true);
    expect(v.boolean().parse('true').ok).toBe(false);
    expect(v.any().parse({ x: 1 })).toEqual({ ok: true, value: { x: 1 } });
  });

  it('keeps prototype-sensitive field errors in a safe map', () => {
    const shape = Object.create(null) as Record<string, ReturnType<typeof v.number>>;
    shape['__proto__'] = v.number();
    const result = v.object(shape).parse(JSON.parse('{"__proto__":"invalid"}'));
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(Object.getPrototypeOf(result.fields)).toBeNull();
      expect(result.fields['__proto__']).toBeDefined();
    }
  });

  it('does not accept inherited properties as validated input', () => {
    const input = Object.create({ email: 'inherited@example.test' }) as Record<string, unknown>;
    const result = v.object({ email: v.string({ email: true }) }).parse(input);
    expect(result.ok).toBe(false);
  });

  it('preserves optional array values and validates sparse array slots', () => {
    expect(v.array(v.string().optional()).parse(['first', undefined, 'third'])).toEqual({
      ok: true,
      value: ['first', undefined, 'third'],
    });

    const sparse = v.array(v.string()).parse(new Array(1));
    expect(sparse.ok).toBe(false);
    if (!sparse.ok) expect(sparse.fields['0']).toBeDefined();
  });

  it('rejects wrong root shapes', () => {
    expect(v.object({}).parse([]).ok).toBe(false);
    expect(v.array(v.string()).parse('x').ok).toBe(false);
    expect(v.string().parse(1).ok).toBe(false);
    expect(v.number().parse(Number.NaN).ok).toBe(false);
  });
});
