import type { Connection } from '@quoravel/orm';

export interface TodoRow {
  id: number;
  title: string;
  done: number;
  created_at?: string;
}

/** Data access for todos, resolved from the container per request. */
export class TodoRepository {
  constructor(private readonly db: Connection) {}

  all(): Promise<TodoRow[]> {
    return this.db.table<TodoRow>('todos').orderBy('id', 'desc').get();
  }

  find(id: number): Promise<TodoRow | null> {
    return this.db.table<TodoRow>('todos').where('id', id).first();
  }

  async create(title: string): Promise<TodoRow> {
    const rows = await this.db
      .table<TodoRow>('todos')
      .insert({ title, done: 0, created_at: new Date().toISOString() });
    return rows[0]!;
  }

  async toggle(id: number): Promise<TodoRow | null> {
    const todo = await this.find(id);
    if (!todo) return null;
    const rows = await this.db
      .table<TodoRow>('todos')
      .where('id', id)
      .update({ done: todo.done ? 0 : 1 });
    return rows[0] ?? null;
  }

  remove(id: number): Promise<number> {
    return this.db.table('todos').where('id', id).delete();
  }
}
