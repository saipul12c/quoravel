import type { Connection } from '@quoravel/orm';

export interface PostRow {
  id: number;
  title: string;
  body: string;
  published: number;
  created_at?: string;
}

/** Data access for posts, resolved from the container per request. */
export class PostRepository {
  constructor(private readonly db: Connection) {}

  all(): Promise<PostRow[]> {
    return this.db.table<PostRow>('posts').where('published', 1).orderBy('id', 'desc').get();
  }

  find(id: number): Promise<PostRow | null> {
    return this.db.table<PostRow>('posts').where('id', id).where('published', 1).first();
  }

  async create(input: { title: string; body: string }): Promise<PostRow> {
    const rows = await this.db.table<PostRow>('posts').insert({
      title: input.title,
      body: input.body,
      published: 1,
      created_at: new Date().toISOString(),
    });
    return rows[0]!;
  }

  remove(id: number): Promise<number> {
    return this.db.table('posts').where('id', id).delete();
  }
}
