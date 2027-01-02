import type { CommandAuditEvent, CommandAuditStore } from './index.js';

/** Minimal SQL surface shared by Quoravel SQLite and PostgreSQL drivers. */
export interface CommandAuditSqlDriver {
  readonly dialect: 'sqlite' | 'postgres';
  execute(sql: string, params?: readonly unknown[]): Promise<number>;
  query<T = Record<string, unknown>>(sql: string, params?: readonly unknown[]): Promise<T[]>;
}

export interface SqlCommandAuditStoreOptions {
  /** SQL identifier only; values are always passed as bound parameters. */
  tableName?: string;
}

const AUDIT_PHASES = new Set(['planned', 'started', 'succeeded', 'failed', 'denied', 'cancelled', 'timed_out']);
const AUDIT_RISKS = new Set(['read', 'write', 'destructive', 'financial', 'sensitive', 'physical']);

function isCommandAuditEvent(value: unknown): value is CommandAuditEvent {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const event = value as Record<string, unknown>;
  return typeof event.commandId === 'string' && event.commandId.length > 0 &&
    typeof event.commandName === 'string' && event.commandName.length > 0 &&
    AUDIT_PHASES.has(String(event.phase)) &&
    typeof event.timestamp === 'string' && Number.isFinite(Date.parse(event.timestamp)) &&
    AUDIT_RISKS.has(String(event.risk)) &&
    (event.actor === undefined || typeof event.actor === 'string') &&
    (event.message === undefined || typeof event.message === 'string');
}

/**
 * Durable SQL-backed audit store. Call ensureSchema() during controlled host
 * startup/migrations before attaching this store to an executor policy.
 */
export class SqlCommandAuditStore implements CommandAuditStore {
  readonly #table: string;

  constructor(private readonly driver: CommandAuditSqlDriver, options: SqlCommandAuditStoreOptions = {}) {
    const table = options.tableName ?? 'quoravel_command_audit';
    if (!/^[a-z_][a-z0-9_]{0,62}$/.test(table)) {
      throw new TypeError('Nama tabel audit harus berupa identifier SQL sederhana.');
    }
    if (!driver || !['sqlite', 'postgres'].includes(driver.dialect)) {
      throw new TypeError('Driver audit harus menggunakan dialect sqlite atau postgres.');
    }
    this.#table = table;
  }

  /** Creates the audit table if absent; production hosts may instead manage it in migrations. */
  async ensureSchema(): Promise<void> {
    const id = this.driver.dialect === 'postgres'
      ? 'BIGSERIAL PRIMARY KEY'
      : 'INTEGER PRIMARY KEY AUTOINCREMENT';
    await this.driver.execute(
      `CREATE TABLE IF NOT EXISTS "${this.#table}" (
        id ${id},
        command_id TEXT NOT NULL,
        actor TEXT NULL,
        phase TEXT NOT NULL,
        occurred_at TEXT NOT NULL,
        risk TEXT NOT NULL,
        event_json TEXT NOT NULL
      )`,
    );
  }

  async append(event: CommandAuditEvent): Promise<void> {
    if (!isCommandAuditEvent(event)) throw new TypeError('Audit event memiliki bentuk yang tidak valid.');
    const serialized = JSON.stringify(event);
    if (typeof serialized !== 'string') throw new TypeError('Audit event harus dapat diserialisasi sebagai JSON.');
    const placeholders = this.driver.dialect === 'postgres'
      ? ['$1', '$2', '$3', '$4', '$5', '$6']
      : ['?', '?', '?', '?', '?', '?'];
    await this.driver.execute(
      `INSERT INTO "${this.#table}" (command_id, actor, phase, occurred_at, risk, event_json) VALUES (${placeholders.join(', ')})`,
      [event.commandId, event.actor ?? null, event.phase, event.timestamp, event.risk, serialized],
    );
  }

  async list(filter: { commandId?: string; actor?: string; limit?: number } = {}): Promise<CommandAuditEvent[]> {
    const limit = filter.limit ?? 100;
    if (!Number.isInteger(limit) || limit < 1 || limit > 500) {
      throw new RangeError('Limit audit harus antara 1 dan 500.');
    }
    const conditions: string[] = [];
    const params: unknown[] = [];
    const bind = (value: unknown): string => {
      params.push(value);
      return this.driver.dialect === 'postgres' ? `$${params.length}` : '?';
    };
    if (filter.commandId) conditions.push(`command_id = ${bind(filter.commandId)}`);
    if (filter.actor) conditions.push(`actor = ${bind(filter.actor)}`);
    const limitPlaceholder = bind(limit);
    const where = conditions.length ? ` WHERE ${conditions.join(' AND ')}` : '';
    const rows = await this.driver.query<{ event_json: string }>(
      `SELECT event_json FROM "${this.#table}"${where} ORDER BY id DESC LIMIT ${limitPlaceholder}`,
      params,
    );
    return rows.map((row) => {
      if (!row || typeof row.event_json !== 'string') throw new TypeError('Baris audit SQL memiliki event_json yang tidak valid.');
      const event: unknown = JSON.parse(row.event_json);
      if (!isCommandAuditEvent(event)) throw new TypeError('Audit event tersimpan memiliki bentuk yang tidak valid.');
      return structuredClone(event);
    });
  }
}
