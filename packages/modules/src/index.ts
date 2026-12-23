/**
 * @quoravel/modules
 *
 * Module registration with declared dependencies and deterministic
 * resolution order (dependencies first, registration order for ties).
 */

export interface ModuleDefinition {
  readonly name: string;
  readonly version?: string;
  readonly dependsOn?: readonly string[];
  readonly providers?: readonly string[];
  readonly enabled?: boolean;
}

export interface RegisteredModule {
  readonly definition: ModuleDefinition;
  readonly order: number;
}

export class ModuleRegistry {
  private readonly modules = new Map<string, ModuleDefinition>();

  register(definition: ModuleDefinition): this {
    const name = definition.name.trim();
    if (!name) throw new Error('Nama modul tidak boleh kosong.');
    if (this.modules.has(name)) throw new Error(`Modul "${name}" sudah terdaftar.`);
    this.modules.set(name, { ...definition, name });
    return this;
  }

  registerAll(definitions: readonly ModuleDefinition[]): this {
    for (const definition of definitions) this.register(definition);
    return this;
  }

  has(name: string): boolean {
    return this.modules.has(name);
  }

  get(name: string): ModuleDefinition | undefined {
    return this.modules.get(name);
  }

  remove(name: string): boolean {
    return this.modules.delete(name);
  }

  names(): string[] {
    return [...this.modules.keys()];
  }

  get size(): number {
    return this.modules.size;
  }

  /** Resolves enabled modules in dependency order. */
  resolve(): RegisteredModule[] {
    const resolved: RegisteredModule[] = [];
    const visiting = new Set<string>();
    const visited = new Set<string>();

    const visit = (name: string, requiredBy?: string): void => {
      if (visited.has(name)) return;
      if (visiting.has(name)) {
        throw new Error(`Dependensi melingkar terdeteksi pada modul "${name}".`);
      }
      const definition = this.modules.get(name);
      if (!definition) {
        const suffix = requiredBy ? ` (dibutuhkan oleh "${requiredBy}")` : '';
        throw new Error(`Modul "${name}"${suffix} tidak ditemukan.`);
      }
      if (definition.enabled === false) {
        if (requiredBy) throw new Error(`Modul "${name}" dinonaktifkan tetapi dibutuhkan oleh "${requiredBy}".`);
        return;
      }
      visiting.add(name);
      for (const dependency of definition.dependsOn ?? []) visit(dependency, name);
      visiting.delete(name);
      visited.add(name);
      resolved.push({ definition, order: resolved.length });
    };

    for (const name of this.modules.keys()) visit(name);
    return resolved;
  }
}

export function createModuleRegistry(definitions: readonly ModuleDefinition[] = []): ModuleRegistry {
  return new ModuleRegistry().registerAll(definitions);
}
