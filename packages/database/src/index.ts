import type { SqlDialect, SqlDriverContract } from '@quoravel/contracts';

/**
 * @quoravel/database
 *
 * Driver-agnostic connection management. Concrete drivers (SQLite,
 * PostgreSQL, ...) are provided by `@quoravel/orm` or userland adapters and
 * registered at runtime, keeping this package free of native dependencies.
 */

export type { SqlDialect, SqlDriverContract } from '@quoravel/contracts';

export interface ConnectionConfig {
  /** Driver name registered in the manager, e.g. `sqlite` or `postgres`. */
  driver: SqlDialect | (string & {});
  /** Connection URL when the driver supports it. */
  url?: string;
  /** File path or database name. */
  database?: string;
  host?: string;
  port?: number;
  username?: string;
  password?: string;
  options?: Record<string, unknown>;
}

export interface DatabaseManagerOptions {
  /** Connection used when `connect()` gets no name. Default `default`. */
  default?: string;
  connections: Record<string, ConnectionConfig>;
}

export type DriverFactory = (
  config: ConnectionConfig,
  name: string,
) => SqlDriverContract | Promise<SqlDriverContract>;

export function defineConnection<T extends ConnectionConfig>(config: T): T {
  return config;
}

export class DatabaseManager {
  private readonly configs: Map<string, ConnectionConfig>;
  private readonly factories = new Map<string, DriverFactory>();
  private readonly drivers = new Map<string, SqlDriverContract>();
  private readonly pending = new Map<string, Promise<SqlDriverContract>>();
  private defaultConnection: string;

  constructor(options: DatabaseManagerOptions) {
    this.configs = new Map(Object.entries(options.connections));
    this.defaultConnection = options.default ?? 'default';
  }

  /** Registers a driver factory under a name (`sqlite`, `postgres`, ...). */
  registerDriver(name: string, factory: DriverFactory): this {
    this.factories.set(name, factory);
    return this;
  }

  getDefaultConnection(): string {
    return this.defaultConnection;
  }

  setDefaultConnection(name: string): this {
    this.defaultConnection = name;
    return this;
  }

  /** Opens (or returns the cached) connection by name. */
  async connect(name?: string): Promise<SqlDriverContract> {
    const key = name ?? this.defaultConnection;

    const cached = this.drivers.get(key);
    if (cached) return cached;

    const inFlight = this.pending.get(key);
    if (inFlight) return inFlight;

    const config = this.configs.get(key);
    if (!config) {
      throw new Error(`Koneksi database "${key}" tidak dikonfigurasi.`);
    }

    const factory = this.factories.get(config.driver);
    if (!factory) {
      throw new Error(
        `Driver database "${config.driver}" belum terdaftar untuk koneksi "${key}".`,
      );
    }

    const promise = Promise.resolve(factory(config, key))
      .then((driver) => {
        this.drivers.set(key, driver);
        return driver;
      })
      .finally(() => {
        this.pending.delete(key);
      });

    this.pending.set(key, promise);
    return promise;
  }

  /** Returns an already opened connection (throws when not connected). */
  connection(name?: string): SqlDriverContract {
    const key = name ?? this.defaultConnection;
    const driver = this.drivers.get(key);
    if (!driver) {
      throw new Error(
        `Koneksi database "${key}" belum dibuka. Panggil connect() terlebih dahulu.`,
      );
    }
    return driver;
  }

  has(name: string): boolean {
    return this.configs.has(name);
  }

  /** Adds or replaces a connection configuration (closes the cached driver). */
  async configure(name: string, config: ConnectionConfig): Promise<this> {
    await this.close(name);
    this.configs.set(name, config);
    return this;
  }

  /** Runs a callback inside a transaction on the named connection. */
  async transaction<T>(
    callback: (driver: SqlDriverContract) => Promise<T>,
    name?: string,
  ): Promise<T> {
    const driver = await this.connect(name);
    return driver.transaction(callback);
  }

  /**
   * Drops cached drivers without closing them. Waits for in-flight
   * connections first so a late resolution cannot repopulate the cache.
   */
  async purge(name?: string): Promise<void> {
    const keys = name === undefined ? new Set([...this.pending.keys()]) : new Set([name]);
    for (const key of keys) {
      const pending = this.pending.get(key);
      if (pending) await pending.catch(() => undefined);
    }

    if (name === undefined) {
      this.drivers.clear();
      this.pending.clear();
    } else {
      this.drivers.delete(name);
      this.pending.delete(name);
    }
  }

  /** Closes and forgets one connection (or the default one). */
  async close(name?: string): Promise<void> {
    const key = name ?? this.defaultConnection;

    const inFlight = this.pending.get(key);
    if (inFlight) {
      this.pending.delete(key);
      await inFlight.catch(() => undefined);
    }

    const driver = this.drivers.get(key);
    if (!driver) return;
    this.drivers.delete(key);
    await driver.close();
  }

  /** Closes every open connection. */
  async closeAll(): Promise<void> {
    const keys = new Set([...this.drivers.keys(), ...this.pending.keys()]);
    for (const key of keys) await this.close(key);
  }
}

export function createDatabase(options: DatabaseManagerOptions): DatabaseManager {
  return new DatabaseManager(options);
}
