import { describe, expect, it } from 'vitest';
import { v } from './schema.js';

describe('schema validation regression hardening', () => {
  it('resets global and sticky regular expressions between parses', () => {
    const global = v.string({ regex: /^user-[a-z]+$/g });
    const sticky = v.string({ regex: /^user-[a-z]+$/y });
    for (let index = 0; index < 5; index += 1) {
      expect(global.parse('user-ana').ok).toBe(true);
      expect(sticky.parse('user-ana').ok).toBe(true);
    }
  });

  it('does not mutate the prototype when parsing special object keys', () => {
    const schema = v.object({ ['__proto__']: v.string() });
    const input = JSON.parse('{"__proto__":"safe"}') as unknown;
    const parsed = schema.parse(input);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(Object.prototype.hasOwnProperty.call(parsed.value, '__proto__')).toBe(true);
      expect(Object.getPrototypeOf(parsed.value)).toBeNull();
      expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    }
  });
});
