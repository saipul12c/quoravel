import { describe, expect, it } from 'vitest';
import { resolveProps } from './component.js';
import type { PropsSchema } from './component.js';

describe('resolveProps', () => {
  it('keeps prototype-sensitive prop names as own properties', () => {
    const schema = Object.create(null) as PropsSchema;
    schema['__proto__'] = { type: 'string' };
    const raw = JSON.parse('{"__proto__":"safe","toString":"value"}') as Record<string, unknown>;

    const resolved = resolveProps(schema, raw);
    expect(Object.getPrototypeOf(resolved)).toBeNull();
    expect(resolved['__proto__']).toBe('safe');
    expect(resolved.toString).toBe('value');
    expect(({} as { polluted?: boolean }).polluted).toBeUndefined();
  });
});
