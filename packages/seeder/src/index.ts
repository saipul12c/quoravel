/**
 * @quoravel/seeder
 *
 * Registry seeder database: pendaftaran, pemilihan berdasarkan nama,
 * pengurutan deterministik, dan eksekusi dengan opsi truncate.
 */

export interface SeederContext {
  /** Nama environment aktif, mis. `development` atau `test`. */
  readonly env: string;
  insert(
    table: string,
    rows: Record<string, unknown> | readonly Record<string, unknown>[],
  ): Promise<void>;
  truncate(table: string): Promise<void>;
}

export interface Seeder {
  /** Nama unik, dipakai untuk memilih seeder tertentu. */
  readonly name: string;
  /** Tabel yang dikosongkan lebih dulu saat opsi truncate aktif. */
  readonly tables?: readonly string[];
  run(context: SeederContext): Promise<void>;
}

export interface SeederRunOptions {
  /** Hanya jalankan seeder dengan nama ini. */
  readonly only?: readonly string[];
  /** Kosongkan tabel terkait sebelum menanam data. */
  readonly truncate?: boolean;
}

export interface SeederResult {
  readonly name: string;
  readonly skipped: boolean;
  readonly durationMs: number;
}

export function defineSeeder(seeder: Seeder): Seeder {
  return seeder;
}

export class SeederRunner {
  private readonly seeders = new Map<string, Seeder>();

  constructor(private readonly context: SeederContext) {}

  register(...seeders: Seeder[]): this {
    for (const seeder of seeders) {
      if (!seeder.name.trim()) throw new Error('Nama seeder tidak boleh kosong.');
      if (this.seeders.has(seeder.name)) {
        throw new Error(`Seeder "${seeder.name}" sudah terdaftar.`);
      }
      this.seeders.set(seeder.name, seeder);
    }
    return this;
  }

  names(): string[] {
    return [...this.seeders.keys()].sort();
  }

  has(name: string): boolean {
    return this.seeders.has(name);
  }

  /**
   * Menjalankan seeder secara berurutan berdasarkan nama. Seeder yang tidak
   * dipilih lewat `only` dilaporkan sebagai `skipped`.
   */
  async run(options: SeederRunOptions = {}): Promise<SeederResult[]> {
    const only = options.only ? new Set(options.only) : null;
    if (only) {
      for (const name of only) {
        if (!this.seeders.has(name)) throw new Error(`Seeder "${name}" tidak terdaftar.`);
      }
    }

    const results: SeederResult[] = [];
    for (const seeder of this.ordered()) {
      if (only && !only.has(seeder.name)) {
        results.push({ name: seeder.name, skipped: true, durationMs: 0 });
        continue;
      }

      const started = performance.now();
      if (options.truncate) {
        for (const table of seeder.tables ?? []) await this.context.truncate(table);
      }
      await seeder.run(this.context);
      results.push({
        name: seeder.name,
        skipped: false,
        durationMs: Math.round(performance.now() - started),
      });
    }

    return results;
  }

  private ordered(): Seeder[] {
    return [...this.seeders.values()].sort((a, b) => a.name.localeCompare(b.name));
  }
}

export function createSeederRunner(context: SeederContext): SeederRunner {
  return new SeederRunner(context);
}
