/**
 * @quoravel/extensions
 *
 * Runtime extension lifecycle. This package manages in-process registration
 * and activation only; installing npm dependencies remains the package
 * manager's responsibility.
 */

export type ExtensionState = 'enabled' | 'disabled';

export interface ExtensionManifest {
  readonly name: string;
  readonly version?: string;
  readonly description?: string;
  readonly dependsOn?: readonly string[];
  readonly optionalDependencies?: readonly string[];
  readonly conflictsWith?: readonly string[];
  readonly capabilities?: readonly string[];
}

export interface ExtensionRecord {
  readonly manifest: ExtensionManifest;
  readonly state: ExtensionState;
  readonly installedAt: number;
}

export type ExtensionDisposer = () => void | Promise<void>;

export interface ExtensionLifecycleContext {
  readonly values?: Readonly<Record<string, unknown>>;
}

export interface ExtensionLifecycle {
  setup?(context: ExtensionLifecycleContext): void | ExtensionDisposer | Promise<void | ExtensionDisposer>;
  shutdown?(context: ExtensionLifecycleContext): void | Promise<void>;
}

export interface ExtensionRuntimeStatus {
  readonly name: string;
  readonly state: 'running' | 'stopped';
}

function cloneRecord(record: ExtensionRecord): ExtensionRecord {
  return {
    ...record,
    manifest: {
      ...record.manifest,
      ...(record.manifest.dependsOn ? { dependsOn: [...record.manifest.dependsOn] } : {}),
      ...(record.manifest.optionalDependencies ? { optionalDependencies: [...record.manifest.optionalDependencies] } : {}),
      ...(record.manifest.conflictsWith ? { conflictsWith: [...record.manifest.conflictsWith] } : {}),
      ...(record.manifest.capabilities ? { capabilities: [...record.manifest.capabilities] } : {}),
    },
  };
}

export class ExtensionManager {
  private readonly extensions = new Map<string, ExtensionRecord>();

  install(manifest: ExtensionManifest): ExtensionRecord {
    const name = manifest.name.trim();
    if (!name) throw new Error('Nama ekstensi tidak boleh kosong.');
    if (this.extensions.has(name)) throw new Error(`Ekstensi "${name}" sudah terpasang.`);

    const normalizeNames = (values: readonly string[] | undefined, field: string): string[] => {
      const names = (values ?? []).map((value) => value.trim());
      if (names.some((value) => !value)) throw new Error(`Nama pada ${field} tidak boleh kosong.`);
      if (new Set(names).size !== names.length) throw new Error(`Daftar ${field} tidak boleh berisi duplikat.`);
      return names;
    };

    const dependsOn = normalizeNames(manifest.dependsOn, 'dependsOn');
    const optionalDependencies = normalizeNames(manifest.optionalDependencies, 'optionalDependencies');
    const conflictsWith = normalizeNames(manifest.conflictsWith, 'conflictsWith');
    const capabilities = normalizeNames(manifest.capabilities, 'capabilities');

    if ([...dependsOn, ...optionalDependencies, ...conflictsWith].includes(name)) {
      throw new Error(`Ekstensi "${name}" tidak boleh mereferensikan dirinya sendiri.`);
    }
    if (dependsOn.some((dependency) => optionalDependencies.includes(dependency))) {
      throw new Error('Dependensi tidak boleh sekaligus wajib dan opsional.');
    }

    const normalized: ExtensionManifest = {
      ...manifest, name, dependsOn, optionalDependencies, conflictsWith, capabilities,
    };
    const record: ExtensionRecord = { manifest: normalized, state: 'disabled', installedAt: Date.now() };
    this.extensions.set(name, record);
    return cloneRecord(record);
  }

  enable(name: string): ExtensionRecord {
    const record = this.require(name);
    for (const dependency of record.manifest.dependsOn ?? []) {
      const target = this.extensions.get(dependency);
      if (!target) throw new Error(`Dependensi "${dependency}" belum terpasang.`);
      this.assertAcyclic(dependency, new Set(), new Set());
      if (target.state !== 'enabled') throw new Error(`Dependensi "${dependency}" belum diaktifkan.`);
    }

    for (const conflict of record.manifest.conflictsWith ?? []) {
      if (this.isEnabled(conflict)) throw new Error(`Ekstensi "${name}" bertentangan dengan "${conflict}".`);
    }
    for (const other of this.extensions.values()) {
      if (other.state === 'enabled' && (other.manifest.conflictsWith ?? []).includes(name)) {
        throw new Error(`Ekstensi "${name}" bertentangan dengan "${other.manifest.name}".`);
      }
    }
    return this.update(name, 'enabled');
  }

  disable(name: string): ExtensionRecord {
    this.require(name);
    for (const [otherName, other] of this.extensions) {
      if (other.state !== 'enabled' || otherName === name) continue;
      if ((other.manifest.dependsOn ?? []).includes(name)) {
        throw new Error(`Ekstensi "${otherName}" bergantung pada "${name}".`);
      }
    }
    return this.update(name, 'disabled');
  }

  uninstall(name: string): boolean {
    this.require(name);
    for (const [otherName, other] of this.extensions) {
      if (otherName !== name && (other.manifest.dependsOn ?? []).includes(name)) {
        throw new Error(`Ekstensi "${otherName}" bergantung pada "${name}".`);
      }
    }
    return this.extensions.delete(name);
  }

  get(name: string): ExtensionRecord | undefined {
    const record = this.extensions.get(name);
    return record ? cloneRecord(record) : undefined;
  }
  has(name: string): boolean { return this.extensions.has(name); }
  isEnabled(name: string): boolean { return this.extensions.get(name)?.state === 'enabled'; }

  list(state?: ExtensionState): ExtensionRecord[] {
    const records = [...this.extensions.values()];
    return (state ? records.filter((record) => record.state === state) : records).map(cloneRecord);
  }

  findByCapability(capability: string): ExtensionRecord[] {
    const key = capability.trim();
    if (!key) throw new Error('Capability tidak boleh kosong.');
    return this.list().filter((record) => record.manifest.capabilities?.includes(key));
  }

  resolveEnabled(): ExtensionRecord[] {
    const resolved: ExtensionRecord[] = [];
    const visiting = new Set<string>();
    const visited = new Set<string>();
    const visit = (name: string): void => {
      if (visited.has(name)) return;
      if (visiting.has(name)) throw new Error(`Dependensi melingkar terdeteksi pada ekstensi "${name}".`);
      const record = this.extensions.get(name);
      if (!record) throw new Error(`Ekstensi "${name}" tidak ditemukan.`);
      if (record.state !== 'enabled') throw new Error(`Dependensi "${name}" belum diaktifkan.`);
      visiting.add(name);
      for (const dependency of record.manifest.dependsOn ?? []) visit(dependency);
      visiting.delete(name);
      visited.add(name);
      resolved.push(record);
    };
    for (const record of this.extensions.values()) if (record.state === 'enabled') visit(record.manifest.name);
    return resolved.map(cloneRecord);
  }

  get size(): number { return this.extensions.size; }

  private assertAcyclic(name: string, visiting: Set<string>, visited: Set<string>): void {
    if (visited.has(name)) return;
    if (visiting.has(name)) throw new Error(`Dependensi melingkar terdeteksi pada ekstensi "${name}".`);
    const record = this.extensions.get(name);
    if (!record) return;
    visiting.add(name);
    for (const dependency of record.manifest.dependsOn ?? []) this.assertAcyclic(dependency, visiting, visited);
    visiting.delete(name);
    visited.add(name);
  }

  private require(name: string): ExtensionRecord {
    const record = this.extensions.get(name);
    if (!record) throw new Error(`Ekstensi "${name}" tidak ditemukan.`);
    return record;
  }

  private update(name: string, state: ExtensionState): ExtensionRecord {
    const record = this.require(name);
    const next: ExtensionRecord = { ...record, state };
    this.extensions.set(name, next);
    return cloneRecord(next);
  }
}

/** Runs extension hooks in-process; it never installs packages or executes shell commands. */
export class ExtensionRuntime {
  private readonly manager: ExtensionManager;
  private readonly lifecycles = new Map<string, ExtensionLifecycle>();
  private readonly running = new Map<string, { context: ExtensionLifecycleContext; dispose?: ExtensionDisposer }>();

  constructor(manager: ExtensionManager) { this.manager = manager; }

  registerLifecycle(name: string, lifecycle: ExtensionLifecycle): this {
    if (!this.manager.has(name)) throw new Error(`Ekstensi "${name}" belum terdaftar.`);
    if (this.lifecycles.has(name)) throw new Error(`Lifecycle ekstensi "${name}" sudah terdaftar.`);
    this.lifecycles.set(name, lifecycle);
    return this;
  }

  async start(name: string, context: ExtensionLifecycleContext = {}): Promise<boolean> {
    if (this.running.has(name)) return false;
    const record = this.manager.get(name);
    if (!record) throw new Error(`Ekstensi "${name}" tidak ditemukan.`);
    for (const dependency of record.manifest.dependsOn ?? []) {
      if (!this.running.has(dependency)) throw new Error(`Dependensi "${dependency}" belum berjalan.`);
    }
    this.manager.enable(name);
    try {
      const dispose = await this.lifecycles.get(name)?.setup?.(context);
      this.running.set(name, { context, ...(dispose ? { dispose } : {}) });
      return true;
    } catch (error) {
      this.manager.disable(name);
      throw error;
    }
  }

  async startAll(context: ExtensionLifecycleContext = {}): Promise<number> {
    const started: string[] = [];
    try {
      for (const record of this.manager.resolveEnabled()) {
        const name = record.manifest.name;
        if (this.running.has(name)) continue;
        for (const dependency of record.manifest.dependsOn ?? []) {
          if (!this.running.has(dependency)) throw new Error(`Dependensi "${dependency}" belum berjalan.`);
        }
        const dispose = await this.lifecycles.get(name)?.setup?.(context);
        this.running.set(name, { context, ...(dispose ? { dispose } : {}) });
        started.push(name);
      }
      return started.length;
    } catch (error) {
      for (const name of started.reverse()) await this.stop(name);
      throw error;
    }
  }

  async stop(name: string): Promise<boolean> {
    const active = this.running.get(name);
    if (!active) return false;
    await active.dispose?.();
    if (active.dispose) this.running.set(name, { context: active.context });
    await this.lifecycles.get(name)?.shutdown?.(active.context);
    this.running.delete(name);
    if (this.manager.isEnabled(name)) this.manager.disable(name);
    return true;
  }

  async stopAll(): Promise<number> {
    const names = [...this.running.keys()].reverse();
    let stopped = 0;
    for (const name of names) { await this.stop(name); stopped += 1; }
    return stopped;
  }

  uninstall(name: string): boolean {
    if (this.running.has(name)) throw new Error(`Ekstensi "${name}" masih berjalan.`);
    this.lifecycles.delete(name);
    return this.manager.uninstall(name);
  }

  status(): ExtensionRuntimeStatus[] {
    return this.manager.list().map((record) => ({
      name: record.manifest.name,
      state: this.running.has(record.manifest.name) ? 'running' : 'stopped',
    }));
  }
}

export function createExtensions(): ExtensionManager { return new ExtensionManager(); }
export function createExtensionRuntime(manager: ExtensionManager): ExtensionRuntime {
  return new ExtensionRuntime(manager);
}
