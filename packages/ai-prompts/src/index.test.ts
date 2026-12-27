import { describe, expect, it } from 'vitest';
import { PromptLibrary, extractVariables, renderTemplate } from './index.js';
describe('prompt templates', () => {
  it('renders variables and handles strict or permissive missing values', () => {
    expect(renderTemplate('Hello {{ name }}', { name: 'Quoravel' })).toBe('Hello Quoravel');
    expect(renderTemplate('Hello {{name}}', {}, { strict: false })).toBe('Hello {{name}}');
    expect(() => renderTemplate('{{missing}}')).toThrow('tidak memiliki nilai');
    expect(extractVariables('{{a}} {{b}} {{a}}')).toEqual(['a', 'b']);
  });
  it('merges defaults, overrides values and manages registered prompts', () => {
    const library = new PromptLibrary().register({ id: 'welcome', template: 'Hi {{name}} from {{city}}', defaults: { city: 'Banjarmasin' } });
    expect(library.render('welcome', { name: 'Dev', city: 'Jakarta' })).toBe('Hi Dev from Jakarta');
    expect(library.get('welcome')?.id).toBe('welcome');
    expect(library.remove('welcome')).toBe(true);
    expect(library.remove('welcome')).toBe(false);
    expect(() => library.render('missing')).toThrow();
  });
});