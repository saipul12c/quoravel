/**
 * @quoravel/load-balancer
 *
 * Health-aware endpoint selection: round-robin, weighted round-robin,
 * random, and least-connections.
 */

export type Strategy = 'round-robin' | 'weighted' | 'random' | 'least-connections';

export interface Endpoint {
  /** Stable identifier, usually a URL or host name. */
  id: string;
  /** Relative weight for weighted strategies. Default 1. */
  weight?: number;
  /** Current in-flight requests (least-connections). */
  active?: number;
  healthy?: boolean;
}

export interface LoadBalancerOptions {
  strategy?: Strategy;
  /** Random source, injectable for tests. */
  random?: () => number;
}

interface EndpointState {
  id: string;
  weight: number;
  active: number;
  healthy: boolean;
}

export class LoadBalancer {
  private readonly endpoints = new Map<string, EndpointState>();
  private readonly strategy: Strategy;
  private readonly random: () => number;
  private cursor = 0;
  private position = 0;

  constructor(endpoints: readonly Endpoint[] = [], options: LoadBalancerOptions = {}) {
    this.strategy = options.strategy ?? 'round-robin';
    this.random = options.random ?? Math.random;
    for (const endpoint of endpoints) this.add(endpoint);
  }

  add(endpoint: Endpoint): this {
    this.endpoints.set(endpoint.id, {
      id: endpoint.id,
      weight: Math.max(1, endpoint.weight ?? 1),
      active: Math.max(0, endpoint.active ?? 0),
      healthy: endpoint.healthy ?? true,
    });
    return this;
  }

  remove(id: string): boolean {
    return this.endpoints.delete(id);
  }

  markHealthy(id: string, healthy = true): this {
    const endpoint = this.endpoints.get(id);
    if (endpoint) endpoint.healthy = healthy;
    return this;
  }

  /** Tracks an in-flight request for `id`. */
  acquire(id: string): this {
    const endpoint = this.endpoints.get(id);
    if (endpoint) endpoint.active += 1;
    return this;
  }

  release(id: string): this {
    const endpoint = this.endpoints.get(id);
    if (endpoint) endpoint.active = Math.max(0, endpoint.active - 1);
    return this;
  }

  /** Picks a healthy endpoint, or `undefined` when none is available. */
  pick(): Endpoint | undefined {
    const pool = [...this.endpoints.values()].filter((endpoint) => endpoint.healthy);
    if (pool.length === 0) return undefined;
    const selected = this.select(pool);
    return {
      id: selected.id,
      weight: selected.weight,
      active: selected.active,
      healthy: selected.healthy,
    };
  }

  private select(pool: EndpointState[]): EndpointState {
    switch (this.strategy) {
      case 'random': {
        const index = Math.min(pool.length - 1, Math.floor(this.random() * pool.length));
        return pool[index] ?? LoadBalancer.head(pool);
      }
      case 'least-connections':
        return pool.reduce(
          (best, endpoint) => (endpoint.active < best.active ? endpoint : best),
          LoadBalancer.head(pool),
        );
      case 'weighted':
        return this.weighted(pool);
      case 'round-robin':
      default: {
        const endpoint = pool[this.cursor % pool.length] ?? LoadBalancer.head(pool);
        this.cursor = (this.cursor + 1) % pool.length;
        return endpoint;
      }
    }
  }

  private weighted(pool: EndpointState[]): EndpointState {
    const total = pool.reduce((sum, endpoint) => sum + endpoint.weight, 0);
    this.position = (this.position + 1) % total;
    let running = 0;
    for (const endpoint of pool) {
      running += endpoint.weight;
      if (this.position < running) return endpoint;
    }
    return LoadBalancer.head(pool);
  }

  private static head(pool: EndpointState[]): EndpointState {
    const [first] = pool;
    if (!first) throw new Error('Daftar endpoint kosong.');
    return first;
  }
}
