
import { basename, join } from 'node:path';
import { readdir } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

import type { LoggerContract } from '@quoravel/contracts';

import type { Connection } from './connection.js';
import { quoteIdentifier } from './grammar.js';

export interface MigrationContext {
  connection: Connection;
}

export interface MigrationFile {
  up(context: MigrationContext): unknown;
  down(context: MigrationContext): unknown;
}

export type MigrationLoader = (
  path: string,
) => Promise<MigrationFile>;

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

export class Migrator {
  private readonly table: string;
  private readonly quotedTable: string;
  private readonly loader: MigrationLoader;

  constructor(
    private readonly connection: Connection,
    private readonly options: MigratorOptions,
  ) {
    this.table =
      options.table ?? '_quoravel_migrations';

    this.quotedTable = quoteIdentifier(this.table);

    this.loader =
      options.loader ??
      (async (path) => {
        return (
          await import(pathToFileURL(path).href)
        ) as MigrationFile;
      });
  }

  async ensureTable(): Promise<void> {
    if (
      this.connection.driver.dialect === 'postgres'
    ) {
      await this.connection.statement(`
        create table if not exists ${this.quotedTable} (
          "id" serial primary key,
          "name" varchar(255) not null unique,
          "batch" integer not null,
          "created_at" timestamp not null default now()
        )
      `);

      return;
    }

    await this.connection.statement(`
      create table if not exists ${this.quotedTable} (
        "id" integer primary key autoincrement,
        "name" varchar(255) not null unique,
        "batch" integer not null,
        "created_at" text not null
      )
    `);
  }

  async files(): Promise<string[]> {
    let entries: string[];

    try {
      entries = await readdir(this.options.directory);
    } catch (error) {
      const code = (
        error as NodeJS.ErrnoException
      ).code;

      if (code === 'ENOENT') {
        return [];
      }

      throw error;
    }

    return entries
      .filter((entry) => {
        return (
          /\.(ts|js|mjs|cjs)$/.test(entry) &&
          !entry.endsWith('.d.ts')
        );
      })
      .sort()
      .map((entry) =>
        join(this.options.directory, entry),
      );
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
    const applied = new Set(
      (await this.applied()).map(
        (record) => record.name,
      ),
    );

    const files = await this.files();

    return files.filter(
      (path) => !applied.has(basename(path)),
    );
  }

  async run(): Promise<string[]> {
    return this.withLock(async () => {
      const records = await this.applied();

      const appliedNames = new Set(
        records.map((record) => record.name),
      );

      const batch =
        records.reduce(
          (max, record) =>
            Math.max(max, record.batch),
          0,
        ) + 1;

      const files = await this.files();

      const pendingFiles = files.filter(
        (path) =>
          !appliedNames.has(basename(path)),
      );

      const ran: string[] = [];

      for (const path of pendingFiles) {
        const name = basename(path);

        const migration = await this.loadMigration(
          path,
        );

        await this.connection.transaction(
          async (tx) => {
            await migration.up({
              connection: tx,
            });

            await tx.table(this.table).insert({
              name,
              batch,
              created_at: new Date().toISOString(),
            });
          },
        );

        ran.push(name);

        this.options.logger?.info(
          `Migrasi dijalankan: ${name}`,
          { batch },
        );
      }

      return ran;
    });
  }

  async rollback(): Promise<string[]> {
    return this.withLock(async () => {
      const records = await this.applied();

      const lastBatch = records.reduce(
        (max, record) =>
          Math.max(max, record.batch),
        0,
      );

      if (lastBatch === 0) {
        return [];
      }

      const files = await this.files();

      const latestRecords = records
        .filter(
          (record) => record.batch === lastBatch,
        )
        .reverse();

      const rolled: string[] = [];

      for (const record of latestRecords) {
        const path = files.find(
          (file) =>
            basename(file) === record.name,
        );

        if (!path) {
          throw new Error(
            `Berkas migrasi "${record.name}" tidak ditemukan. ` +
            'Rollback dibatalkan.',
          );
        }

        const migration = await this.loadMigration(
          path,
        );

        await this.connection.transaction(
          async (tx) => {
            await migration.down({
              connection: tx,
            });

            await tx
              .table(this.table)
              .where('name', record.name)
              .delete();
          },
        );

        rolled.push(record.name);

        this.options.logger?.info(
          `Migrasi dibatalkan: ${record.name}`,
          { batch: lastBatch },
        );
      }

      return rolled;
    });
  }

  async status(): Promise<{
    applied: MigrationRecord[];
    pending: string[];
  }> {
    const applied = await this.applied();

    const appliedNames = new Set(
      applied.map((record) => record.name),
    );

    const files = await this.files();

    const pending = files.filter(
      (path) =>
        !appliedNames.has(basename(path)),
    );

    return {
      applied,
      pending,
    };
  }

  private async loadMigration(
    path: string,
  ): Promise<MigrationFile> {
    const name = basename(path);

    const migration = await this.loader(path);

    if (
      !migration ||
      typeof migration !== 'object' ||
      typeof migration.up !== 'function' ||
      typeof migration.down !== 'function'
    ) {
      throw new Error(
        `Berkas migrasi "${name}" harus memiliki ` +
        'fungsi up() dan down().',
      );
    }

    return migration;
  }

  private async withLock<T>(
    fn: () => Promise<T>,
  ): Promise<T> {
    if (
      this.connection.driver.dialect !== 'postgres'
    ) {
      return fn();
    }

    const lockable = this.connection.driver as {
      withAdvisoryLock?: <R>(
        key: number,
        callback: () => Promise<R>,
      ) => Promise<R>;
    };

    if (
      typeof lockable.withAdvisoryLock !== 'function'
    ) {
      throw new Error(
        'PostgreSQL migration membutuhkan driver ' +
        'yang mendukung advisory lock.',
      );
    }

    return lockable.withAdvisoryLock(
      ADVISORY_LOCK_KEY,
      fn,
    );
  }
}
