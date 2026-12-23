/**
 * @quoravel/database-replication
 *
 * Pemilihan koneksi read/write: operasi tulis selalu ke primary, operasi
 * baca ke replika sehat dengan strategi round-robin, least-lag, atau acak.
 */

export type ReplicaStrategy = 'round-robin' | 'least-lag' | 'random';

export interface ReplicaNode<TConnection> {
  readonly name: string;
  readonly connection: TConnection;
  /** Estimasi lag replikasi dalam milidetik (kecil = lebih segar). */
  readonly lagMs?: number;
}

export interface ReplicationOptions<TConnection> {
  readonly primary: ReplicaNode<TConnection>;
  readonly replicas?: readonly ReplicaNode<TConnection>[];
  readonly strategy?: ReplicaStrategy;
  /** Baca dialihkan ke primary selama jendela ini setelah penulisan. Default `0`. */
  readonly stickyReadMs?: number;
}

export interface ReplicationStats<TConnection> {
  readonly primary: ReplicaNode<TConnection>;
  readonly replicas: readonly (ReplicaNode<TConnection> & { readonly healthy: boolean })[];
  readonly reads: number;
  readonly writes: number;
  readonly stickyReads: number;
}

export class ReplicationManager<TConnection> {
  private readonly primary: ReplicaNode<TConnection>;
  private readonly replicas: ReplicaNode<TConnection>[];
  private readonly unhealthy = new Set<string>();
  private readonly strategy: ReplicaStrategy;
  private readonly stickyReadMs: number;
  private cursor = 0;
  private lastWriteAt = 0;
  private reads = 0;
  private writes = 0;
  private stickyReads = 0;

  constructor(options: ReplicationOptions<TConnection>) {
    this.primary = options.primary;
    this.replicas = [...(options.replicas ?? [])];
    this.strategy = options.strategy ?? 'round-robin';
    this.stickyReadMs = Math.max(0, options.stickyReadMs ?? 0);
  }

  /** Koneksi untuk operasi tulis; mencatat waktu tulis untuk sticky read. */
  write(): TConnection {
    this.writes++;
    this.lastWriteAt = Date.now();
    return this.primary.connection;
  }

  /** Koneksi untuk operasi baca (primary bila tidak ada replika sehat). */
  read(): TConnection {
    this.reads++;
    if (this.isSticky()) {
      this.stickyReads++;
      return this.primary.connection;
    }
    const replica = this.pick();
    return replica ? replica.connection : this.primary.connection;
  }

  addReplica(node: ReplicaNode<TConnection>): this {
    if (this.replicas.some((replica) => replica.name === node.name)) {
      throw new Error(`Replika "${node.name}" sudah terdaftar.`);
    }
    this.replicas.push(node);
    return this;
  }

  markUnhealthy(name: string): this {
    this.unhealthy.add(name);
    return this;
  }

  markHealthy(name: string): this {
    this.unhealthy.delete(name);
    return this;
  }

  healthyReplicas(): ReplicaNode<TConnection>[] {
    return this.replicas.filter((replica) => !this.unhealthy.has(replica.name));
  }

  stats(): ReplicationStats<TConnection> {
    return {
      primary: this.primary,
      replicas: this.replicas.map((replica) => ({
        ...replica,
        healthy: !this.unhealthy.has(replica.name),
      })),
      reads: this.reads,
      writes: this.writes,
      stickyReads: this.stickyReads,
    };
  }

  private isSticky(): boolean {
    return this.stickyReadMs > 0 && Date.now() - this.lastWriteAt < this.stickyReadMs;
  }

  private pick(): ReplicaNode<TConnection> | undefined {
    const healthy = this.healthyReplicas();
    if (healthy.length === 0) return undefined;

    if (this.strategy === 'least-lag') {
      return healthy.reduce((best, node) =>
        (node.lagMs ?? 0) < (best.lagMs ?? 0) ? node : best,
      );
    }
    if (this.strategy === 'random') {
      return healthy[Math.floor(Math.random() * healthy.length)];
    }

    const node = healthy[this.cursor % healthy.length];
    this.cursor = (this.cursor + 1) % healthy.length;
    return node;
  }
}

export function createReplication<TConnection>(
  options: ReplicationOptions<TConnection>,
): ReplicationManager<TConnection> {
  return new ReplicationManager(options);
}
