import type { Connection } from '@quoravel/orm';

export interface PostRow {
  id: number;
  title: string;
  body: string;
  published: number;
  created_at?: string;
}

export interface PostInput {
  title: string;
  body: string;
  published: boolean;
}

export class PostRepository {
  constructor(private readonly db: Connection) {}

  all(): Promise<PostRow[]> {
    return this.db.table<PostRow>('posts').orderBy('id', 'desc').get();
  }

  page(page: number, perPage: number): Promise<PostRow[]> {
    return this.db
      .table<PostRow>('posts')
      .where('published', 1)
      .orderBy('id', 'desc')
      .limit(perPage)
      .offset((page - 1) * perPage)
      .get();
  }

  count(): Promise<number> {
    return this.db.table<PostRow>('posts').where('published', 1).count();
  }

  find(id: number): Promise<PostRow | null> {
    return this.db.table<PostRow>('posts').where('id', id).where('published', 1).first();
  }

  async create(input: PostInput): Promise<PostRow> {
    const rows = await this.db.table<PostRow>('posts').insert({
      title: input.title,
      body: input.body,
      published: input.published ? 1 : 0,
      created_at: new Date().toISOString(),
    });
    return rows[0]!;
  }

  async update(id: number, input: PostInput): Promise<PostRow | null> {
    const rows = await this.db
      .table<PostRow>('posts')
      .where('id', id)
      .update({
        title: input.title,
        body: input.body,
        published: input.published ? 1 : 0,
      });
    return rows[0] ?? null;
  }

  remove(id: number): Promise<number> {
    return this.db.table('posts').where('id', id).delete();
  }
}
