import { basename, join } from 'node:path';
import { readdir } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import type { LoggerContract } from '@quoravel/contracts';
import type { Connection } from './connection.js';

export interface MigrationContext {
  connection: Connection;
}

export interface MigrationFile {
  up(context: MigrationContext): unknown;
  down(context: MigrationContext): unknown;
}

export type MigrationLoader = (path: string) => Promise<MigrationFile>;

export interface MigratorOptions {
  directory: string;
  table?: string;
  loader?: MigrationLoader;
  logger?: LoggerContract;
}

export interface MigrationRecord {
  name: string;
  batch: number;
}

const ADVISORY_LOCK_KEY = 727_001;

/**
 * Runs `up`/`down` migrations tracked in `_quoravel_migrations`.
 * PostgreSQL uses an advisory lock so two processes never migrate together.
 */
export class Migrator {
  private readonly table: string;
  private readonly loader: MigrationLoader;

  constructor(
    private readonly connection: Connection,
    private readonly options: MigratorOptions,
  ) {
    this.table = options.table ?? '_quoravel_migrations';
    this.loader =
      options.loader ??
      (async (path) => (await import(pathToFileURL(path).href)) as MigrationFile);
  }

  async ensureTable(): Promise<void> {
    if (this.connection.driver.dialect === 'postgres') {
      await this.connection.statement(
        `create table if not exists "${this.table}" ("id" serial primary key, "name" varchar(255) not null unique, "batch" integer not null, "created_at" timestamp not null default now())`,
      );
    } else {
      await this.connection.statement(
        `create table if not exists "${this.table}" ("id" integer primary key autoincrement, "name" varchar(255) not null unique, "batch" integer not null, "created_at" text not null)`,
      );
    }
  }

  async files(): Promise<string[]> {
    let entries: string[];
    try {
      entries = await readdir(this.options.directory);
    } catch {
      return [];
    }
    return entries
      .filter((entry) => /\.(ts|js|mjs|cjs)$/.test(entry) && !entry.endsWith('.d.ts'))
      .sort()
      .map((entry) => join(this.options.directory, entry));
  }

  async applied(): Promise<MigrationRecord[]> {
    await this.ensureTable();
    return this.connection
      .table<MigrationRecord>(this.table)
      .select('name', 'batch')
      .orderBy('id', 'asc')
      .get();
  }

  async pending(): Promise<string[]> {
    const applied = new Set((await this.applied()).map((record) => record.name));
    return (await this.files()).filter((path) => !applied.has(basename(path)));
  }

  async run(): Promise<string[]> {
    return this.withLock(async () => {
      const records = await this.applied();
      const batch = records.reduce((max, record) => Math.max(max, record.batch), 0) + 1;
      const ran: string[] = [];

      for (const path of await this.pending()) {
        const name = basename(path);
        const migration = await this.loader(path);

        await this.connection.transaction(async (tx) => {
          await migration.up({ connection: tx });
          await tx.table(this.table).insert({
            name,
            batch,
            created_at: new Date().toISOString(),
          });
        });

        ran.push(name);
        this.options.logger?.info(`Migrasi dijalankan: ${name}`, { batch });
      }
      return ran;
    });
  }

  async rollback(): Promise<string[]> {
    return this.withLock(async () => {
      const records = await this.applied();
      const lastBatch = records.reduce((max, record) => Math.max(max, record.batch), 0);
      if (lastBatch === 0) return [];

      const files = await this.files();
      const rolled: string[] = [];

      for (const record of records.filter((r) => r.batch === lastBatch).reverse()) {
        const path = files.find((file) => basename(file) === record.name);
        if (!path) {
          throw new Error(`Berkas migrasi "${record.name}" tidak ditemukan; rollback dibatalkan.`);
        }

        const migration = await this.loader(path);
        await this.connection.transaction(async (tx) => {
          await migration.down({ connection: tx });
          await tx.table(this.table).where('name', record.name).delete();
        });

        rolled.push(record.name);
        this.options.logger?.info(`Migrasi dibatalkan: ${record.name}`, { batch: lastBatch });
      }
      return rolled;
    });
  }

  async status(): Promise<{ applied: MigrationRecord[]; pending: string[] }> {
    return { applied: await this.applied(), pending: await this.pending() };
  }

  private async withLock<T>(fn: () => Promise<T>): Promise<T> {
    if (this.connection.driver.dialect !== 'postgres') return fn();

    // Session-level advisory lock must be held on one dedicated connection.
    const lockable = this.connection.driver as {
      withAdvisoryLock?: <R>(key: number, callback: () => Promise<R>) => Promise<R>;
    };

    if (typeof lockable.withAdvisoryLock === 'function') {
      return lockable.withAdvisoryLock(ADVISORY_LOCK_KEY, fn);
    }
    return fn();
  }
}
