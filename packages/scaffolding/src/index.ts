/**
 * @quoravel/scaffolding
 *
 * Component scaffolding: register templates, render them with a
 * context and get a list of files ready to be written.
 */

export interface TemplateFile {
  /** Relative path, may contain `{{name}}` placeholders. */
  path: string;
  /** File body, may contain `{{name}}` placeholders. */
  content: string;
}

export interface Template {
  name: string;
  description?: string;
  files: TemplateFile[];
}

export type ScaffoldVariables = Record<string, string | number | boolean>;

export interface ScaffoldOptions {
  /** Variables merged into the template context. */
  variables?: ScaffoldVariables;
  /** Throw when a placeholder has no matching variable. Default `true`. */
  strict?: boolean;
}

export interface ScaffoldedFile {
  path: string;
  content: string;
}

const PLACEHOLDER = /\{\{\s*([\w.]+)\s*\}\}/g;

/** Replaces `{{key}}` placeholders with values from `variables`. */
export function interpolate(input: string, variables: ScaffoldVariables, strict = true): string {
  return input.replace(PLACEHOLDER, (match, key: string) => {
    const value = variables[key];
    if (value === undefined) {
      if (strict) throw new Error(`Variabel "${key}" tidak ditemukan.`);
      return match;
    }
    return String(value);
  });
}

export function pascalCase(value: string): string {
  return value
    .split(/[^a-zA-Z0-9]+/)
    .filter((part) => part.length > 0)
    .map((part) => `${part.charAt(0).toUpperCase()}${part.slice(1)}`)
    .join('');
}

export function kebabCase(value: string): string {
  return value
    .replace(/([a-z0-9])([A-Z])/g, '$1-$2')
    .replace(/[\s_]+/g, '-')
    .toLowerCase();
}

export class Scaffolder {
  private readonly templates = new Map<string, Template>();

  register(template: Template): this {
    this.templates.set(template.name, template);
    return this;
  }

  has(name: string): boolean {
    return this.templates.has(name);
  }

  list(): Template[] {
    return [...this.templates.values()];
  }

  /** Renders every file of the template with the given variables. */
  render(name: string, options: ScaffoldOptions = {}): ScaffoldedFile[] {
    const template = this.templates.get(name);
    if (!template) throw new Error(`Template "${name}" tidak terdaftar.`);
    const strict = options.strict ?? true;
    const variables = this.buildVariables(options.variables ?? {});
    return template.files.map((file) => ({
      path: interpolate(file.path, variables, strict),
      content: interpolate(file.content, variables, strict),
    }));
  }

  private buildVariables(variables: ScaffoldVariables): ScaffoldVariables {
    const name = String(variables['name'] ?? 'component');
    return {
      ...variables,
      name,
      pascalName: pascalCase(name),
      kebabName: kebabCase(name),
    };
  }
}

export function createScaffolder(templates: Template[] = []): Scaffolder {
  const scaffolder = new Scaffolder();
  for (const template of templates) scaffolder.register(template);
  return scaffolder;
}
