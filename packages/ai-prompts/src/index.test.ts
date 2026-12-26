import { describe, expect, it } from 'vitest';
import { PromptLibrary, extractVariables, renderTemplate, validatePromptVariables } from './index.js';
describe('prompt templates', () => {
  it('renders variables and handles strict or permissive missing values', () => {
    expect(renderTemplate('Hello {{ name }}', { name: 'Quoravel' })).toBe('Hello Quoravel');
    expect(renderTemplate('Hello {{name}}', {}, { strict: false })).toBe('Hello {{name}}');
    expect(() => renderTemplate('{{missing}}')).toThrow('tidak memiliki nilai');
    expect(extractVariables('{{a}} {{b}} {{a}}')).toEqual(['a', 'b']);
  });
  it('supports safe nested paths and rejects prototype properties', () => {
    expect(renderTemplate('Hello {{user.name}}', { user: { name: 'Quoravel' } })).toBe('Hello Quoravel');
    expect(() => renderTemplate('{{constructor}}', {})).toThrow('tidak memiliki nilai');
    expect(() => renderTemplate('{{user.__proto__}}', { user: {} })).toThrow('tidak memiliki nilai');
  });
  it('validates declared required variables and primitive types', () => {
    const definitions = [{ name: 'user.name', type: 'string' as const }, { name: 'count', type: 'number' as const }, { name: 'optional', required: false, type: 'boolean' as const }];
    expect(validatePromptVariables(definitions, { user: { name: 'Dev' }, count: 2 })).toEqual([]);
    expect(validatePromptVariables(definitions, { user: {}, count: '2' })).toHaveLength(2);
  });
  it('merges defaults, validates inputs and manages registered prompts', () => {
    const library = new PromptLibrary().register({ id: 'welcome', template: 'Hi {{name}} from {{city}}', defaults: { city: 'Banjarmasin' }, variables: [{ name: 'name', type: 'string' }, { name: 'city', type: 'string' }] });
    expect(library.render('welcome', { name: 'Dev', city: 'Jakarta' })).toBe('Hi Dev from Jakarta');
    expect(library.get('welcome')?.id).toBe('welcome');
    expect(() => library.render('welcome', { name: 12 })).toThrow('harus bertipe string');
    expect(library.remove('welcome')).toBe(true); expect(library.remove('welcome')).toBe(false);
    expect(() => library.render('missing')).toThrow();
  });
  it('keeps revisions and returns deep defensive copies', () => {
    const library = new PromptLibrary().register({
      id: 'summary', template: 'First {{text}}', defaults: { nested: { value: 'safe' } },
    }).register({ id: 'summary', template: 'Second {{text}}' });
    expect(library.get('summary')?.revision).toBe(2);
    expect(library.getRevision('summary', 1)?.template).toBe('First {{text}}');
    expect(library.listRevisions('summary').map((item) => item.revision)).toEqual([1, 2]);
    const current = library.get('summary'); if (current) current.template = 'mutated';
    const first = library.getRevision('summary', 1);
    const nestedDefaults = first?.defaults?.nested;
    if (nestedDefaults && typeof nestedDefaults === 'object') nestedDefaults.value = 'mutated';
    expect(library.render('summary', { text: 'content' })).toBe('Second content');
    expect(library.getRevision('summary', 1)?.defaults?.nested).toEqual({ value: 'safe' });
  });
});
