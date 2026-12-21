import type { LoggerContract, LogLevel, ServiceProviderContract } from '@quoravel/contracts';
import { TOKEN } from '@quoravel/contracts';
import { Container } from './container.js';
import { ConfigRepository } from './config.js';
import { loadEnvironment } from './env.js';
import { createLogger } from './logger.js';

export type ProviderClass = new (app: Application) => ServiceProviderContract;

/**
 * Application kernel: a service container plus configuration, environment
 * loading, logging and the service provider lifecycle.
 */
export class Application extends Container {
  readonly basePath: string;
  private readonly providers: ServiceProviderContract[] = [];
  private booted = false;

  constructor(basePath: string = process.cwd()) {
    super();
    this.basePath = basePath;
    this.registerBaseBindings();
  }

  get config(): ConfigRepository {
    return this.resolve(TOKEN.Config);
  }

  get logger(): LoggerContract {
    return this.resolve(TOKEN.Logger);
  }

  get isBooted(): boolean {
    return this.booted;
  }

  /** Loads `.env` (process environment wins) and syncs it into config. */
  loadEnvironment(file = '.env'): this {
    const values = loadEnvironment(this.basePath, file);
    const env = process.env.APP_ENV ?? values.APP_ENV ?? 'development';
    this.config.merge({ env: { name: env, values } });

    const level = (process.env.LOG_LEVEL ?? 'info') as LogLevel;
    this.instance(
      TOKEN.Logger,
      createLogger({
        env: env === 'production' ? 'production' : env === 'test' ? 'test' : 'development',
        level,
      }),
    );
    return this;
  }

  registerProvider(provider: ServiceProviderContract | ProviderClass): this {
    const instance =
      typeof provider === 'function' ? new (provider as ProviderClass)(this) : provider;
    instance.register();
    this.providers.push(instance);
    return this;
  }

  registerProviders(providers: Array<ServiceProviderContract | ProviderClass>): this {
    for (const provider of providers) this.registerProvider(provider);
    return this;
  }

  boot(): this {
    if (this.booted) return this;
    for (const provider of this.providers) provider.boot?.();
    this.booted = true;
    return this;
  }

  private registerBaseBindings(): void {
    this.instance(TOKEN.Application, this);
    this.instance(TOKEN.Container, this);
    this.instance(Application, this);
    this.instance(Container, this);
    this.instance(TOKEN.Config, new ConfigRepository());
    this.instance(TOKEN.Logger, createLogger());
  }
}
