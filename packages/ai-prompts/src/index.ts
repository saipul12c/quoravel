/**
 * @quoravel/ai-prompts
 *
 * Prompt templates with `{{variable}}` placeholders, default values and a
 * small library for registering and rendering prompts by id.
 */

export type PromptVariables = Record<string, string | number | boolean>;

export interface PromptTemplate {
  id: string;
  /** Template body, e.g. "Ringkas {{text}} dalam {{language}}." */
  template: string;
  /** Default values applied when a variable is missing. */
  defaults?: PromptVariables;
  description?: string;
}

export interface RenderOptions {
  /** Throw when a placeholder has no value. Default `true`. */
  strict?: boolean;
}

const PLACEHOLDER = /\{\{\s*([\w.]+)\s*\}\}/g;

/** Replaces every `{{name}}` placeholder using `variables`. */
export function renderTemplate(
  template: string,
  variables: PromptVariables = {},
  options: RenderOptions = {},
): string {
  const strict = options.strict ?? true;
  return template.replace(PLACEHOLDER, (match, name: string) => {
    const value = variables[name];
    if (value === undefined) {
      if (strict) throw new Error(`Variabel prompt "${name}" tidak memiliki nilai.`);
      return match;
    }
    return String(value);
  });
}

/** Placeholder names used by a template, without duplicates. */
export function extractVariables(template: string): string[] {
  const names = new Set<string>();
  for (const match of template.matchAll(PLACEHOLDER)) {
    const name = match[1];
    if (name !== undefined) names.add(name);
  }
  return [...names];
}

export class PromptLibrary {
  private readonly prompts = new Map<string, PromptTemplate>();

  register(prompt: PromptTemplate): this {
    if (!prompt.id.trim()) throw new Error('Id prompt tidak boleh kosong.');
    this.prompts.set(prompt.id, prompt);
    return this;
  }

  get(id: string): PromptTemplate | undefined {
    return this.prompts.get(id);
  }

  list(): PromptTemplate[] {
    return [...this.prompts.values()];
  }

  remove(id: string): boolean {
    return this.prompts.delete(id);
  }

  /** Renders the prompt, merging its defaults with `variables`. */
  render(id: string, variables: PromptVariables = {}, options: RenderOptions = {}): string {
    const prompt = this.prompts.get(id);
    if (!prompt) throw new Error(`Prompt "${id}" tidak terdaftar.`);
    const merged: PromptVariables = { ...(prompt.defaults ?? {}), ...variables };
    return renderTemplate(prompt.template, merged, options);
  }
}

export function createPromptLibrary(prompts: readonly PromptTemplate[] = []): PromptLibrary {
  const library = new PromptLibrary();
  for (const prompt of prompts) library.register(prompt);
  return library;
}
