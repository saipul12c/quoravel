/**
 * @quoravel/repository
 *
 * Abstraksi repository: kontrak CRUD + kriteria query, implementasi
 * in-memory untuk pengujian, dan helper pencocokan/pengurutan.
 */

export interface Identifiable {
  readonly id: string | number;
}

export interface OrderBy<TEntity> {
  readonly field: keyof TEntity;
  readonly direction?: 'asc' | 'desc';
}

export interface Criteria<TEntity> {
  /** Cocokkan properti dengan nilai persis. */
  readonly where?: Partial<TEntity>;
  readonly orderBy?: OrderBy<TEntity>;
  readonly limit?: number;
  readonly offset?: number;
}

export interface Repository<TEntity extends Identifiable> {
  find(id: TEntity['id']): Promise<TEntity | null>;
  findOrFail(id: TEntity['id']): Promise<TEntity>;
  all(criteria?: Criteria<TEntity>): Promise<TEntity[]>;
  count(criteria?: Criteria<TEntity>): Promise<number>;
  save(entity: TEntity): Promise<TEntity>;
  delete(id: TEntity['id']): Promise<boolean>;
}

export class EntityNotFoundError extends Error {
  constructor(
    readonly id: string | number,
    readonly label: string,
  ) {
    super(`${label} dengan id "${id}" tidak ditemukan.`);
    this.name = 'EntityNotFoundError';
  }
}

export function matchesCriteria<TEntity>(
  entity: TEntity,
  criteria: Criteria<TEntity> = {},
): boolean {
  const where = criteria.where;
  if (!where) return true;
  for (const key of Object.keys(where) as (keyof TEntity)[]) {
    if (entity[key] !== where[key]) return false;
  }
  return true;
}

function toComparable(value: unknown): string | number {
  if (typeof value === 'number') return value;
  if (typeof value === 'bigint') return Number(value);
  if (value instanceof Date) return value.getTime();
  if (typeof value === 'boolean') return value ? 1 : 0;
  return String(value ?? '');
}

export function compareValues(left: unknown, right: unknown): number {
  const a = toComparable(left);
  const b = toComparable(right);
  if (typeof a === 'number' && typeof b === 'number') return a - b;
  return String(a).localeCompare(String(b));
}

export function compareBy<TEntity>(
  a: TEntity,
  b: TEntity,
  orderBy: OrderBy<TEntity>,
): number {
  const result = compareValues(a[orderBy.field], b[orderBy.field]);
  return orderBy.direction === 'desc' ? -result : result;
}

/** Repository in-memory: berguna untuk pengujian dan prototipe. */
export class InMemoryRepository<TEntity extends Identifiable>
  implements Repository<TEntity>
{
  private readonly items = new Map<TEntity['id'], TEntity>();

  constructor(
    initial: readonly TEntity[] = [],
    private readonly label = 'Entitas',
  ) {
    for (const entity of initial) this.items.set(entity.id, entity);
  }

  async find(id: TEntity['id']): Promise<TEntity | null> {
    return this.items.get(id) ?? null;
  }

  async findOrFail(id: TEntity['id']): Promise<TEntity> {
    const entity = await this.find(id);
    if (!entity) throw new EntityNotFoundError(id, this.label);
    return entity;
  }

  async all(criteria: Criteria<TEntity> = {}): Promise<TEntity[]> {
    const result = [...this.items.values()].filter((entity) =>
      matchesCriteria(entity, criteria),
    );

    const orderBy = criteria.orderBy;
    if (orderBy) result.sort((a, b) => compareBy(a, b, orderBy));

    const offset = Math.max(0, criteria.offset ?? 0);
    const limit = criteria.limit ?? Number.POSITIVE_INFINITY;
    if (limit === Number.POSITIVE_INFINITY) return result.slice(offset);
    return result.slice(offset, offset + limit);
  }

  async count(criteria: Criteria<TEntity> = {}): Promise<number> {
    return [...this.items.values()].filter((entity) => matchesCriteria(entity, criteria))
      .length;
  }

  async save(entity: TEntity): Promise<TEntity> {
    this.items.set(entity.id, entity);
    return entity;
  }

  async delete(id: TEntity['id']): Promise<boolean> {
    return this.items.delete(id);
  }
}

export function createInMemoryRepository<TEntity extends Identifiable>(
  initial: readonly TEntity[] = [],
  label = 'Entitas',
): InMemoryRepository<TEntity> {
  return new InMemoryRepository(initial, label);
}
