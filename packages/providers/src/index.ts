/**
 * @quoravel/providers
 *
 * Service provider lifecycle: every provider gets a `register` phase
 * (bindings) and a `boot` phase (side effects), run in priority order.
 * Deferred providers only run when booted explicitly.
 */

export interface ProviderContainer {
  bind(key: string, value: unknown): void;
  resolve<T = unknown>(key: string): T | undefined;
}

export type ProviderPhase = 'registered' | 'booted';

export interface ServiceProvider {
  readonly name: string;
  /** Lower runs first. Default `10`. */
  readonly priority?: number;
  /** Only runs when another provider boots it explicitly. */
  readonly deferred?: boolean;
  register?(container: ProviderContainer): void | Promise<void>;
  boot?(container: ProviderContainer): void | Promise<void>;
}

export interface ProviderStatus {
  readonly name: string;
  readonly phase: ProviderPhase;
  readonly priority: number;
}

const DEFAULT_PRIORITY = 10;

export class ProviderRegistry {
  private readonly container: ProviderContainer;
  private readonly providers = new Map<string, ServiceProvider>();
  private readonly phases = new Map<string, ProviderPhase>();

  constructor(container: ProviderContainer) {
    this.container = container;
  }

  add(provider: ServiceProvider): this {
    const name = provider.name.trim();
    if (!name) throw new Error('Nama provider tidak boleh kosong.');
    if (this.providers.has(name)) throw new Error(`Provider "${name}" sudah terdaftar.`);
    this.providers.set(name, provider);
    return this;
  }

  addAll(providers: readonly ServiceProvider[]): this {
    for (const provider of providers) this.add(provider);
    return this;
  }

  has(name: string): boolean {
    return this.providers.has(name);
  }

  status(name: string): ProviderStatus | undefined {
    const provider = this.providers.get(name);
    const phase = this.phases.get(name);
    if (!provider || !phase) return undefined;
    return { name, phase, priority: provider.priority ?? DEFAULT_PRIORITY };
  }

  /** Runs every non-deferred `register` hook exactly once. */
  async registerAll(): Promise<number> {
    return this.runPhase('register');
  }

  /** Ensures registration, then runs every non-deferred `boot` hook. */
  async bootAll(): Promise<number> {
    await this.registerAll();
    return this.runPhase('boot');
  }

  /** Boots one provider on demand (useful for deferred providers). */
  async boot(name: string): Promise<boolean> {
    const provider = this.providers.get(name);
    if (!provider) throw new Error(`Provider "${name}" tidak ditemukan.`);
    if (this.phases.get(name) === 'booted') return false;
    await provider.boot?.(this.container);
    this.phases.set(name, 'booted');
    return true;
  }

  list(): ProviderStatus[] {
    return [...this.providers.keys()]
      .map((name) => this.status(name))
      .filter((status): status is ProviderStatus => status !== undefined);
  }

  private async runPhase(phase: 'register' | 'boot'): Promise<number> {
    const ordered = [...this.providers.values()].sort(
      (a, b) => (a.priority ?? DEFAULT_PRIORITY) - (b.priority ?? DEFAULT_PRIORITY),
    );
    let count = 0;
    for (const provider of ordered) {
      if (provider.deferred) continue;
      if (phase === 'register' && this.phases.has(provider.name)) continue;
      if (phase === 'boot' && this.phases.get(provider.name) === 'booted') continue;
      if (phase === 'register') {
        await provider.register?.(this.container);
        this.phases.set(provider.name, 'registered');
      } else {
        await provider.boot?.(this.container);
        this.phases.set(provider.name, 'booted');
      }
      count += 1;
    }
    return count;
  }
}

export function createProviders(container: ProviderContainer): ProviderRegistry {
  return new ProviderRegistry(container);
}
