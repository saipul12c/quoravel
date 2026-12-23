/**
 * @quoravel/unit-of-work
 *
 * Melacak entity baru, berubah, dan dihapus dalam satu unit kerja, lalu
 * menerapkan semuanya secara atomik lewat port transaksi.
 */

export type EntityState = 'new' | 'clean' | 'dirty' | 'removed';

export interface PersistChange<TEntity = unknown> {
  readonly type: 'insert' | 'update' | 'delete';
  readonly entity: TEntity;
}

/** Port transaksi yang disediakan lapisan database. */
export interface UnitOfWorkPort {
  begin(): Promise<void>;
  persist(change: PersistChange): Promise<void>;
  commit(): Promise<void>;
  rollback(): Promise<void>;
}

export interface CommitResult {
  readonly inserted: number;
  readonly updated: number;
  readonly deleted: number;
}

interface TrackedEntity {
  readonly entity: object;
  readonly snapshot: string;
  state: EntityState;
}

export class UnitOfWork {
  private readonly tracked = new Map<object, TrackedEntity>();

  /** Mendaftarkan entity sebagai `new` atau `clean`. */
  register<T extends object>(entity: T, state: 'new' | 'clean' = 'clean'): T {
    if (this.tracked.has(entity)) return entity;
    this.tracked.set(entity, { entity, snapshot: serialize(entity), state });
    return entity;
  }

  /** Menandai entity berubah (diabaikan untuk entity `new` atau `removed`). */
  markDirty(entity: object): void {
    const tracked = this.tracked.get(entity);
    if (tracked && tracked.state !== 'new' && tracked.state !== 'removed') {
      tracked.state = 'dirty';
    }
  }

  /** Menandai entity untuk dihapus; entity tak terdaftar tetap dilacak. */
  remove(entity: object): void {
    const tracked = this.tracked.get(entity);
    if (tracked) {
      tracked.state = 'removed';
      return;
    }
    this.tracked.set(entity, { entity, snapshot: serialize(entity), state: 'removed' });
  }

  stateOf(entity: object): EntityState | undefined {
    return this.tracked.get(entity)?.state;
  }

  /** Mendeteksi perubahan lewat snapshot dan menandai entity menjadi `dirty`. */
  detectChanges(): number {
    let dirty = 0;
    for (const tracked of this.tracked.values()) {
      if (tracked.state === 'clean' && serialize(tracked.entity) !== tracked.snapshot) {
        tracked.state = 'dirty';
        dirty++;
      }
    }
    return dirty;
  }

  /** Daftar perubahan yang akan dipersist, sesuai urutan pendaftaran. */
  getChanges(): PersistChange[] {
    const changes: PersistChange[] = [];
    for (const tracked of this.tracked.values()) {
      if (tracked.state === 'new') changes.push({ type: 'insert', entity: tracked.entity });
      else if (tracked.state === 'dirty') changes.push({ type: 'update', entity: tracked.entity });
      else if (tracked.state === 'removed') {
        changes.push({ type: 'delete', entity: tracked.entity });
      }
    }
    return changes;
  }

  isDirty(): boolean {
    return this.getChanges().length > 0;
  }

  /** Menerapkan semua perubahan dalam satu transaksi. */
  async commit(port: UnitOfWorkPort): Promise<CommitResult> {
    this.detectChanges();
    const changes = this.getChanges();
    const result = { inserted: 0, updated: 0, deleted: 0 };

    await port.begin();
    try {
      for (const change of changes) {
        await port.persist(change);
        if (change.type === 'insert') result.inserted++;
        else if (change.type === 'update') result.updated++;
        else result.deleted++;
      }
      await port.commit();
    } catch (error) {
      await port.rollback().catch(() => undefined);
      throw error;
    }

    this.clear();
    return result;
  }

  /** Melupakan semua entity yang dilacak. */
  clear(): void {
    this.tracked.clear();
  }
}

/** Serialisasi deterministik untuk membandingkan snapshot. */
function serialize(entity: object): string {
  return (
    JSON.stringify(entity, (_key, value: unknown) => {
      if (value instanceof Date) return value.toISOString();
      if (typeof value === 'bigint') return value.toString();
      return value;
    }) ?? '{}'
  );
}

export function createUnitOfWork(): UnitOfWork {
  return new UnitOfWork();
}
