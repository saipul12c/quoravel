/**
 * @quoravel/extensions
 *
 * Extension lifecycle: install a manifest, then enable, disable or
 * uninstall it while keeping dependency constraints intact. Extensions
 * start disabled and dependencies are checked when enabling.
 */

export type ExtensionState = 'enabled' | 'disabled';

export interface ExtensionManifest {
  readonly name: string;
  readonly version?: string;
  readonly description?: string;
  readonly dependsOn?: readonly string[];
}

export interface ExtensionRecord {
  readonly manifest: ExtensionManifest;
  readonly state: ExtensionState;
  readonly installedAt: number;
}

export class ExtensionManager {
  private readonly extensions = new Map<string, ExtensionRecord>();

  install(manifest: ExtensionManifest): ExtensionRecord {
    const name = manifest.name.trim();
    if (!name) throw new Error('Nama ekstensi tidak boleh kosong.');
    if (this.extensions.has(name)) throw new Error(`Ekstensi "${name}" sudah terpasang.`);
    const record: ExtensionRecord = {
      manifest: { ...manifest, name },
      state: 'disabled',
      installedAt: Date.now(),
    };
    this.extensions.set(name, record);
    return record;
  }

  enable(name: string): ExtensionRecord {
    const record = this.require(name);
    for (const dependency of record.manifest.dependsOn ?? []) {
      const target = this.extensions.get(dependency);
      if (!target) throw new Error(`Dependensi "${dependency}" belum terpasang.`);
      if (target.state !== 'enabled') throw new Error(`Dependensi "${dependency}" belum diaktifkan.`);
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
    return this.extensions.get(name);
  }

  has(name: string): boolean {
    return this.extensions.has(name);
  }

  isEnabled(name: string): boolean {
    return this.extensions.get(name)?.state === 'enabled';
  }

  list(state?: ExtensionState): ExtensionRecord[] {
    const records = [...this.extensions.values()];
    return state ? records.filter((record) => record.state === state) : records;
  }

  get size(): number {
    return this.extensions.size;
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
    return next;
  }
}

export function createExtensions(): ExtensionManager {
  return new ExtensionManager();
}
