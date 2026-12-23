import type { Connection } from './connection.js';
import type { QueryBuilder, Row } from './query-builder.js';

/**
 * Minimal model layer. Each model class can own a connection. A connection
 * assigned to the base Model remains a backwards-compatible default.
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
  private static readonly connections = new WeakMap<object, Connection>();
  private static defaultConnection: Connection | null = null;

  static setConnection(this: typeof Model, connection: Connection | null): void {
    if (this === Model) {
      Model.defaultConnection = connection;
      return;
    }
    if (connection) Model.connections.set(this, connection);
    else Model.connections.delete(this);
  }

  static getConnection(this: typeof Model): Connection {
    const connection = Model.connections.get(this) ?? Model.defaultConnection;
    if (!connection) {
      throw new Error(
        `Model ${this.name} belum memiliki koneksi database. Panggil ${this.name}.setConnection().`,
      );
    }
    return connection;
  }

  static query<TRow = Row>(this: typeof Model): QueryBuilder<TRow> {
    const table = this.table;
    if (!table) throw new Error(`Model ${this.name} belum mendefinisikan static table.`);
    return this.getConnection().table<TRow>(table);
  }

  static async find<TRow = Row>(this: typeof Model, id: number | string): Promise<TRow | null> {
    return this.query<TRow>().where('id', id).first();
  }

  static async all<TRow = Row>(this: typeof Model): Promise<TRow[]> {
    return this.query<TRow>().get();
  }

  static async where<TRow = Row>(this: typeof Model, column: string, value: unknown): Promise<TRow[]> {
    return this.query<TRow>().where(column, value).get();
  }

  static async create<TRow = Row>(this: typeof Model, values: Row): Promise<TRow | undefined> {
    const rows = await this.query<TRow>().insert<TRow>(values);
    return rows[0];
  }
}
