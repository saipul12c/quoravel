import type { Connection } from './connection.js';
import type { QueryBuilder, Row } from './query-builder.js';

/**
 * Minimal model layer: subclasses set `static table` and share a connection.
 *
 * ```ts
 * class Todo extends Model {
 *   static table = 'todos';
 * }
 * Todo.setConnection(connection);
 * const todos = await Todo.all();
 * ```
 */
export abstract class Model {
  static table = '';
  private static sharedConnection: Connection | null = null;

  static setConnection(connection: Connection | null): void {
    Model.sharedConnection = connection;
  }

  static getConnection(): Connection {
    if (!Model.sharedConnection) {
      throw new Error('Model belum memiliki koneksi database. Panggil Model.setConnection().');
    }
    return Model.sharedConnection;
  }

  static query<TRow = Row>(): QueryBuilder<TRow> {
    const table = (this as unknown as typeof Model).table;
    if (!table) throw new Error(`Model ${this.name} belum mendefinisikan static table.`);
    return Model.getConnection().table<TRow>(table);
  }

  static async find<TRow = Row>(id: number | string): Promise<TRow | null> {
    return this.query<TRow>().where('id', id).first();
  }

  static async all<TRow = Row>(): Promise<TRow[]> {
    return this.query<TRow>().get();
  }

  static async where<TRow = Row>(column: string, value: unknown): Promise<TRow[]> {
    return this.query<TRow>().where(column, value).get();
  }

  static async create<TRow = Row>(values: Row): Promise<TRow | undefined> {
    const rows = await this.query<TRow>().insert<TRow>(values);
    return rows[0];
  }
}
