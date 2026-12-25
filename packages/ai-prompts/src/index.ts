/** @quoravel/ai-prompts — safe prompt rendering, validation and revision history. */
export type PromptScalar = string | number | boolean;
export interface PromptVariables { [key: string]: PromptScalar | PromptVariables }
export type PromptVariableType = 'string' | 'number' | 'boolean';
export interface PromptVariableDefinition { name: string; type?: PromptVariableType; required?: boolean; description?: string }
export interface PromptTemplate {
  id: string; template: string; defaults?: PromptVariables;
  variables?: readonly PromptVariableDefinition[]; description?: string; revision?: number;
}
export interface RenderOptions { strict?: boolean }
const PLACEHOLDER = /\\{\\{\\s*([\\w.]+)\\s*\\}\\}/g;
const FORBIDDEN = new Set(['__proto__', 'prototype', 'constructor']);
function resolveVariable(variables: PromptVariables, path: string): PromptScalar | undefined {
  const segments = path.split('.');
  if (segments.some((segment) => !segment || FORBIDDEN.has(segment))) return undefined;
  let current: PromptScalar | PromptVariables = variables;
  for (const segment of segments) {
    if (typeof current !== 'object' || current === null || !Object.prototype.hasOwnProperty.call(current, segment)) return undefined;
    current = current[segment] as PromptScalar | PromptVariables;
  }
  return typeof current === 'string' || typeof current === 'number' || typeof current === 'boolean' ? current : undefined;
}
export function validatePromptVariables(definitions: readonly PromptVariableDefinition[], variables: PromptVariables): string[] {
  const errors: string[] = []; const seen = new Set<string>();
  for (const definition of definitions) {
    if (!definition.name.trim() || seen.has(definition.name)) { errors.push(`Definisi variabel prompt "${definition.name}" kosong atau duplikat.`); continue; }
    seen.add(definition.name);
    const value = resolveVariable(variables, definition.name);
    if (value === undefined) { if (definition.required !== false) errors.push(`Variabel prompt "${definition.name}" wajib diisi.`); continue; }
    if (definition.type && typeof value !== definition.type) errors.push(`Variabel prompt "${definition.name}" harus bertipe ${definition.type}.`);
  }
  return errors;
}
export function renderTemplate(template: string, variables: PromptVariables = {}, options: RenderOptions = {}): string {
  const strict = options.strict ?? true;
  return template.replace(PLACEHOLDER, (match, name: string) => {
    const value = resolveVariable(variables, name);
    if (value === undefined) { if (strict) throw new Error(`Variabel prompt "${name}" tidak memiliki nilai atau bukan nilai primitif.`); return match; }
    return String(value);
  });
}
export function extractVariables(template: string): string[] {
  const names = new Set<string>();
  for (const match of template.matchAll(PLACEHOLDER)) { const name = match[1]; if (name !== undefined) names.add(name); }
  return [...names];
}
function cloneVariables(variables: PromptVariables): PromptVariables {
  return Object.fromEntries(Object.entries(variables).map(([key, value]) => [
    key,
    typeof value === 'object' && value !== null ? cloneVariables(value) : value,
  ]));
}
function clonePrompt(prompt: PromptTemplate): PromptTemplate {
  return {
    ...prompt,
    ...(prompt.defaults === undefined ? {} : { defaults: cloneVariables(prompt.defaults) }),
    ...(prompt.variables === undefined ? {} : { variables: prompt.variables.map((item) => ({ ...item })) }),
  };
}
export class PromptLibrary {
  private readonly prompts = new Map<string, PromptTemplate>();
  private readonly revisions = new Map<string, PromptTemplate[]>();
  register(prompt: PromptTemplate): this {
    if (!prompt.id.trim()) throw new Error('Id prompt tidak boleh kosong.');
    const history = this.revisions.get(prompt.id) ?? [];
    const stored = clonePrompt({ ...prompt, revision: history.length + 1 });
    history.push(stored); this.revisions.set(prompt.id, history); this.prompts.set(prompt.id, stored); return this;
  }
  get(id: string): PromptTemplate | undefined { const prompt = this.prompts.get(id); return prompt ? clonePrompt(prompt) : undefined; }
  getRevision(id: string, revision: number): PromptTemplate | undefined {
    const prompt = this.revisions.get(id)?.find((item) => item.revision === revision); return prompt ? clonePrompt(prompt) : undefined;
  }
  listRevisions(id: string): PromptTemplate[] { return (this.revisions.get(id) ?? []).map(clonePrompt); }
  list(): PromptTemplate[] { return [...this.prompts.values()].map(clonePrompt); }
  remove(id: string): boolean { return this.prompts.delete(id); }
  render(id: string, variables: PromptVariables = {}, options: RenderOptions = {}): string {
    const prompt = this.prompts.get(id); if (!prompt) throw new Error(`Prompt "${id}" tidak terdaftar.`);
    const merged: PromptVariables = { ...(prompt.defaults ?? {}), ...variables };
    if (prompt.variables) { const errors = validatePromptVariables(prompt.variables, merged); if (errors.length) throw new Error(errors.join(' ')); }
    return renderTemplate(prompt.template, merged, options);
  }
}
export function createPromptLibrary(prompts: readonly PromptTemplate[] = []): PromptLibrary {
  const library = new PromptLibrary(); for (const prompt of prompts) library.register(prompt); return library;
}
