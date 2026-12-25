/**
 * @quoravel/transactions
 *
 * Manajemen transaksi database: retry, savepoint bertingkat, dan rollback
 * otomatis saat callback gagal.
 */

export type IsolationLevel =
  | 'read uncommitted'
  | 'read committed'
  | 'repeatable read'
  | 'serializable';

/** Operasi dasar yang harus disediakan driver database. */
export interface TransactionDriver {
  begin(options?: { readonly isolation?: IsolationLevel }): Promise<void>;
  commit(): Promise<void>;
  rollback(): Promise<void>;
  exec(sql: string): Promise<void>;
}

export interface TransactionOptions {
  /** Total percobaan termasuk percobaan pertama. Default `1`. */
  readonly attempts?: number;
  /** Level isolasi diteruskan ke driver saat `begin`. */
  readonly isolation?: IsolationLevel;
}

const SAVEPOINT_NAME = /^[A-Za-z_][A-Za-z0-9_]*$/;

function assertSavepointName(name: string): string {
  if (!SAVEPOINT_NAME.test(name)) throw new Error(`Nama savepoint tidak valid: "${name}".`);
  return name;
}

export class Transaction {
  private readonly savepoints: string[] = [];
  private sequence = 0;
  private finished = false;

  constructor(private readonly driver: TransactionDriver) {}

  get active(): boolean {
    return !this.finished;
  }

  get savepointCount(): number {
    return this.savepoints.length;
  }

  /** Menjalankan statement mentah di dalam transaksi. */
  async exec(sql: string): Promise<void> {
    this.assertActive();
    await this.driver.exec(sql);
  }

  /** Membuat savepoint dan mengembalikan namanya. */
  async savepoint(name?: string): Promise<string> {
    this.assertActive();
    const savepoint = assertSavepointName(name ?? `sp_${++this.sequence}`);
    await this.driver.exec(`savepoint ${savepoint}`);
    this.savepoints.push(savepoint);
    return savepoint;
  }

  /** Membatalkan perubahan setelah savepoint tanpa melepasnya. */
  async rollbackTo(name: string): Promise<void> {
    this.assertActive();
    await this.driver.exec(`rollback to savepoint ${assertSavepointName(name)}`);
    const index = this.savepoints.lastIndexOf(name);
    if (index >= 0) this.savepoints.length = index + 1;
  }

  /** Melepas savepoint; perubahan setelahnya dipertahankan. */
  async release(name: string): Promise<void> {
    this.assertActive();
    await this.driver.exec(`release savepoint ${assertSavepointName(name)}`);
    const index = this.savepoints.lastIndexOf(name);
    if (index >= 0) this.savepoints.splice(index, 1);
  }

  /** @internal Dipakai `TransactionManager` setelah commit/rollback. */
  finish(): void {
    this.finished = true;
  }

  private assertActive(): void {
    if (this.finished) throw new Error('Transaksi sudah selesai.');
  }
}

export class TransactionManager {
  constructor(private readonly driver: TransactionDriver) {}

  /**
   * Menjalankan callback dalam transaksi. Bila callback melempar error,
   * transaksi di-rollback lalu dicoba ulang hingga `attempts` habis.
   */
  async run<T>(
    callback: (transaction: Transaction) => Promise<T>,
    options: TransactionOptions = {},
  ): Promise<T> {
    const attempts = options.attempts ?? 1;
    if (!Number.isSafeInteger(attempts) || attempts < 1) {
      throw new RangeError('attempts transaksi harus bilangan bulat positif.');
    }
    const beginOptions = options.isolation ? { isolation: options.isolation } : undefined;
    let lastError: unknown;

    for (let attempt = 1; attempt <= attempts; attempt++) {
      const transaction = new Transaction(this.driver);
      await this.driver.begin(beginOptions);
      try {
        const result = await callback(transaction);
        await this.driver.commit();
        transaction.finish();
        return result;
      } catch (error) {
        await this.driver.rollback().catch(() => undefined);
        transaction.finish();
        lastError = error;
      }
    }

    throw lastError instanceof Error
      ? lastError
      : new Error('Transaksi gagal.', { cause: lastError });
  }
}

export function createTransactionManager(driver: TransactionDriver): TransactionManager {
  return new TransactionManager(driver);
}
