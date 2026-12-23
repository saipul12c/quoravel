import type { ServiceProviderContract } from '@quoravel/contracts';
import { Application } from '@quoravel/core';
import type { ProviderClass } from '@quoravel/core';
import { createHooks } from '@quoravel/hooks';
import type { HookRegistry } from '@quoravel/hooks';

/**
 * @quoravel/kernel
 *
 * Owns the `Application` instance and drives its lifecycle:
 * environment -> providers -> boot -> running -> terminate.
 * Every phase emits a hook so packages and plugins can observe it.
 */

export type KernelPhase =
  | 'idle'
  | 'registering'
  | 'booting'
  | 'running'
  | 'terminating'
  | 'terminated';

export type KernelProvider = ServiceProviderContract | ProviderClass;

export interface KernelOptions {
  /** Application root directory. Defaults to `process.cwd()`. */
  basePath?: string;
  /** Service providers registered during bootstrap. */
  providers?: KernelProvider[];
  /** Load `.env` before providers run. Default `true`. */
  loadEnvironment?: boolean;
  /** Environment file name. Default `.env`. */
  envFile?: string;
  /** Shared hook registry. A new one is created when omitted. */
  hooks?: HookRegistry;
}

/** Lifecycle event names emitted by the kernel. */
export const KERNEL_HOOKS = {
  registering: 'app.registering',
  booting: 'app.booting',
  booted: 'app.booted',
  terminating: 'app.terminating',
  terminated: 'app.terminated',
} as const;

export class Kernel {
  readonly app: Application;
  readonly hooks: HookRegistry;
  private readonly options: KernelOptions;
  private readonly providers: KernelProvider[] = [];
  private phase: KernelPhase = 'idle';
  private bootPromise: Promise<this> | null = null;

  constructor(options: KernelOptions = {}) {
    this.options = options;
    this.app = new Application(options.basePath ?? process.cwd());
    this.hooks = options.hooks ?? createHooks();
    for (const provider of options.providers ?? []) this.providers.push(provider);
  }

  get currentPhase(): KernelPhase {
    return this.phase;
  }

  get isRunning(): boolean {
    return this.phase === 'running';
  }

  /** Adds a provider. Only possible before `bootstrap()` starts. */
  register(provider: KernelProvider): this {
    if (this.phase !== 'idle') {
      throw new Error('Service provider hanya dapat didaftarkan sebelum bootstrap.');
    }
    this.providers.push(provider);
    return this;
  }

  /**
   * Loads the environment, registers providers and boots the application.
   * Concurrent callers share the same in-flight promise.
   */
  async bootstrap(): Promise<this> {
    if (this.phase === 'running') return this;

    if (this.phase === 'registering' || this.phase === 'booting') {
      if (this.bootPromise) return this.bootPromise;
      throw new Error(`Kernel tidak dapat bootstrap pada fase "${this.phase}".`);
    }

    if (this.phase !== 'idle') {
      throw new Error(`Kernel tidak dapat bootstrap pada fase "${this.phase}".`);
    }

    return (this.bootPromise ??= this.doBootstrap());
  }

  private async doBootstrap(): Promise<this> {
    this.phase = 'registering';
    if (this.options.loadEnvironment ?? true) {
      this.app.loadEnvironment(this.options.envFile);
    }
    await this.hooks.runAction(KERNEL_HOOKS.registering, this.app);

    this.app.registerProviders(this.providers);

    this.phase = 'booting';
    await this.hooks.runAction(KERNEL_HOOKS.booting, this.app);
    this.app.boot();
    await this.hooks.runAction(KERNEL_HOOKS.booted, this.app);

    this.phase = 'running';
    return this;
  }

  /** Disposes scoped resources and marks the kernel as terminated. */
  async terminate(reason?: unknown): Promise<void> {
    if (this.phase === 'terminated' || this.phase === 'terminating') return;

    this.phase = 'terminating';
    await this.hooks.runAction(KERNEL_HOOKS.terminating, { app: this.app, reason });
    await this.app.dispose();
    await this.hooks.runAction(KERNEL_HOOKS.terminated, { app: this.app, reason });
    this.phase = 'terminated';
  }

  /** Boots the kernel, runs `callback`, then always terminates. */
  async run<T>(callback: (app: Application, kernel: Kernel) => T | Promise<T>): Promise<T> {
    await this.bootstrap();
    try {
      return await callback(this.app, this);
    } finally {
      await this.terminate();
    }
  }
}

export function createKernel(options: KernelOptions = {}): Kernel {
  return new Kernel(options);
}
