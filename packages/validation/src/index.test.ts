import { describe, expect, it } from 'vitest';
import { ValidationError, array, number, object, string } from './index.js';

const user = object({
  name: string({ min: 2, trim: true }),
  age: number({ min: 0, integer: true }).optional(),
  tags: array(string({ max: 5 })).default([]),
});

describe('@quoravel/validation', () => {
  it('mem-parse nilai dan menerapkan transform/default', () => {
    expect(user.parse({ name: ' Ada ', age: 3 })).toEqual({
      name: 'Ada',
      age: 3,
      tags: [],
    });
  });

  it('mengembalikan fields per kolom saat tidak valid', () => {
    const result = user.validate({ name: 'A', age: -1 });
    expect(result.ok).toBe(false);

    if (!result.ok) {
      expect(result.fields.name).toEqual(['Minimal 2 karakter.']);
      expect(result.fields.age).toEqual(['Minimal 0.']);
    }
  });

  it('melempar ValidationError dari parse()', () => {
    expect(() => user.parse({ name: 1 })).toThrow(ValidationError);
  });

  it('mendukung optional dan nullable', () => {
    expect(user.parse({ name: 'Ada' })).toEqual({ name: 'Ada', tags: [] });
    expect(string().nullable().parse(null)).toBe(null);
    expect(string().optional().parse(undefined)).toBe(undefined);
  });

  it('melaporkan path bertingkat pada array of object', () => {
    const schema = array(object({ title: string({ min: 3 }) }));
    const result = schema.validate([{ title: 'ok' }, { title: 'x' }]);

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.fields['1.title']).toEqual(['Minimal 3 karakter.']);
    }
  });
});
