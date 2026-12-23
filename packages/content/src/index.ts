/**
 * @quoravel/content
 *
 * Content management abstraction: typed entries with lifecycle states,
 * a query filter and an in-memory repository implementation.
 */

export type ContentStatus = 'draft' | 'review' | 'published' | 'archived';

export interface ContentItem {
  id: string;
  slug: string;
  title: string;
  body: string;
  status: ContentStatus;
  tags: string[];
  createdAt: Date;
  updatedAt: Date;
  publishedAt?: Date;
}

export interface ContentQuery {
  status?: ContentStatus;
  tag?: string;
  search?: string;
  limit?: number;
}

export interface ContentRepository {
  find(id: string): Promise<ContentItem | undefined>;
  findBySlug(slug: string): Promise<ContentItem | undefined>;
  save(item: ContentItem): Promise<ContentItem>;
  delete(id: string): Promise<boolean>;
  query(filter?: ContentQuery): Promise<ContentItem[]>;
}

export interface CreateContentInput {
  slug: string;
  title: string;
  body?: string;
  tags?: string[];
  status?: ContentStatus;
}

export function createContentItem(input: CreateContentInput): ContentItem {
  const now = new Date();
  const slug = input.slug.trim().toLowerCase();
  if (!slug) throw new Error('Slug konten tidak boleh kosong.');
  const item: ContentItem = {
    id: `content_${slug}`,
    slug,
    title: input.title,
    body: input.body ?? '',
    status: input.status ?? 'draft',
    tags: input.tags ?? [],
    createdAt: now,
    updatedAt: now,
  };
  if (item.status === 'published') item.publishedAt = now;
  return item;
}

/** Publishes an item, stamping both `publishedAt` and `updatedAt`. */
export function publishContent(item: ContentItem, at: Date = new Date()): ContentItem {
  return { ...item, status: 'published', publishedAt: at, updatedAt: at };
}

export function matchesQuery(item: ContentItem, filter: ContentQuery = {}): boolean {
  if (filter.status && item.status !== filter.status) return false;
  if (filter.tag && !item.tags.includes(filter.tag)) return false;
  if (filter.search) {
    const needle = filter.search.toLowerCase();
    const haystack = `${item.title} ${item.body}`.toLowerCase();
    if (!haystack.includes(needle)) return false;
  }
  return true;
}

export class InMemoryContentRepository implements ContentRepository {
  private readonly items = new Map<string, ContentItem>();

  async find(id: string): Promise<ContentItem | undefined> {
    return this.items.get(id);
  }

  async findBySlug(slug: string): Promise<ContentItem | undefined> {
    return [...this.items.values()].find((item) => item.slug === slug);
  }

  async save(item: ContentItem): Promise<ContentItem> {
    const stored: ContentItem = { ...item, updatedAt: new Date() };
    this.items.set(stored.id, stored);
    return stored;
  }

  async delete(id: string): Promise<boolean> {
    return this.items.delete(id);
  }

  async query(filter: ContentQuery = {}): Promise<ContentItem[]> {
    const results = [...this.items.values()]
      .filter((item) => matchesQuery(item, filter))
      .sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime());
    return filter.limit !== undefined ? results.slice(0, Math.max(0, filter.limit)) : results;
  }
}
