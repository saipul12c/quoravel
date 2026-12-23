/**
 * @quoravel/migrations
 *
 * Pencatatan dan eksekusi migrasi database: registrasi migrasi, perencanaan
 * batch, rollback per batch, dan status penerapan.
 */

/** Koneksi minimum yang dibutuhkan migrator. */
export interface MigrationAdapter {
  exec(sql: string): Promise<void>;
}

export interface MigrationContext {
  readonly adapter: MigrationAdapter;
  /** Nomor batch migrasi yang sedang dijalankan. */
  readonly batch: number;
}

export interface Migration {
  /** Identitas unik, biasanya berawalan timestamp agar urut kronologis. */
  readonly id: string;
  up(context: MigrationContext): Promise<void>;
  down(context: MigrationContext): Promise<void>;
}

export interface MigrationRecord {
  readonly id: string;
  readonly batch: number;
  readonly appliedAt: Date;
}

export interface MigrationStatus {
  readonly id: string;
  readonly applied: boolean;
  readonly batch: number | null;
}

export interface MigrationPlan {
  readonly batch: number;
  readonly pending: readonly Migration[];
}

export interface MigrationRunResult {
  readonly batch: number;
  readonly applied: readonly string[];
}

export function defineMigration(migration: Migration): Migration {
  return migration;
}

export class Migrator {
  private readonly migrations = new Map<string, Migration>();
  private readonly records: MigrationRecord[];

  constructor(
    private readonly adapter: MigrationAdapter,
    records: readonly MigrationRecord[] = [],
  ) {
    this.records = [...records];
  }

  /** Mendaftarkan satu atau beberapa migrasi sekaligus. */
  register(...migrations: Migration[]): this {
    for (const migration of migrations) {
      if (!migration.id.trim()) throw new Error('ID migrasi tidak boleh kosong.');
      if (this.migrations.has(migration.id)) {
        throw new Error(`Migrasi "${migration.id}" sudah terdaftar.`);
      }
      this.migrations.set(migration.id, migration);
    }
    return this;
  }

  /** Migrasi terdaftar yang belum pernah diterapkan, urut berdasarkan id. */
  pending(): Migration[] {
    const applied = new Set(this.records.map((record) => record.id));
    return [...this.migrations.values()]
      .filter((migration) => !applied.has(migration.id))
      .sort((a, b) => a.id.localeCompare(b.id));
  }

  applied(): readonly MigrationRecord[] {
    return [...this.records].sort((a, b) => a.id.localeCompare(b.id));
  }

  nextBatch(): number {
    return this.records.reduce((max, record) => Math.max(max, record.batch), 0) + 1;
  }

  plan(): MigrationPlan {
    return { batch: this.nextBatch(), pending: this.pending() };
  }

  status(): MigrationStatus[] {
    return [...this.migrations.keys()].sort().map((id) => {
      const record = this.records.find((item) => item.id === id);
      return { id, applied: record !== undefined, batch: record?.batch ?? null };
    });
  }

  /** Menerapkan migrasi tertunda (opsional dibatasi `steps`). */
  async up(steps = Number.POSITIVE_INFINITY): Promise<MigrationRunResult> {
    const batch = this.nextBatch();
    const applied: string[] = [];
    for (const migration of this.pending()) {
      if (applied.length >= steps) break;
      await migration.up({ adapter: this.adapter, batch });
      this.records.push({ id: migration.id, batch, appliedAt: new Date() });
      applied.push(migration.id);
    }
    return { batch, applied };
  }

  /** Membatalkan batch terakhir (opsional dibatasi `steps` migrasi). */
  async down(steps = Number.POSITIVE_INFINITY): Promise<MigrationRunResult> {
    const applied = [...this.applied()].reverse();
    const batch = applied[0]?.batch ?? 0;
    const rolledBack: string[] = [];

    for (const record of applied) {
      if (record.batch !== batch || rolledBack.length >= steps) break;
      const migration = this.migrations.get(record.id);
      if (!migration) throw new Error(`Migrasi "${record.id}" tidak terdaftar.`);
      await migration.down({ adapter: this.adapter, batch });
      this.removeRecord(record.id);
      rolledBack.push(record.id);
    }

    return { batch, applied: rolledBack };
  }

  private removeRecord(id: string): void {
    const index = this.records.findIndex((record) => record.id === id);
    if (index >= 0) this.records.splice(index, 1);
  }
}

export function createMigrator(
  adapter: MigrationAdapter,
  records: readonly MigrationRecord[] = [],
): Migrator {
  return new Migrator(adapter, records);
}
