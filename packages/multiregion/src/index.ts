/**
 * @quoravel/multiregion
 *
 * Registri wilayah, pemilihan region terdekat, dan failover sederhana.
 */

export type RegionStatus = 'healthy' | 'degraded' | 'offline';

export interface Region {
  readonly id: string;
  readonly provider: string;
  readonly location: string;
  readonly latitude?: number;
  readonly longitude?: number;
  /** Prioritas failover; lebih kecil dipilih lebih dulu. Default `100`. */
  readonly priority?: number;
  readonly status: RegionStatus;
  readonly replicatedAt?: string;
}

export interface ReplicationPolicy {
  readonly mode: 'primary-replica' | 'active-active';
  readonly minReplicas: number;
  readonly maxLagMs: number;
}

export interface GeoPoint {
  readonly latitude: number;
  readonly longitude: number;
}

export function distanceKm(a: GeoPoint, b: GeoPoint): number {
  const toRadians = (degrees: number): number => (degrees * Math.PI) / 180;
  const earthRadius = 6371;
  const deltaLat = toRadians(b.latitude - a.latitude);
  const deltaLon = toRadians(b.longitude - a.longitude);
  const latA = toRadians(a.latitude);
  const latB = toRadians(b.latitude);
  const h = Math.sin(deltaLat / 2) ** 2 + Math.cos(latA) * Math.cos(latB) * Math.sin(deltaLon / 2) ** 2;
  return 2 * earthRadius * Math.asin(Math.sqrt(h));
}

export class RegionRegistry {
  private readonly regions = new Map<string, Region>();

  constructor(
    private readonly policy: ReplicationPolicy = { mode: 'primary-replica', minReplicas: 2, maxLagMs: 60_000 },
  ) {}

  register(region: Region): this {
    if (this.regions.has(region.id)) throw new Error(`Region "${region.id}" sudah terdaftar.`);
    this.regions.set(region.id, region);
    return this;
  }

  get(id: string): Region {
    const region = this.regions.get(id);
    if (!region) throw new Error(`Region "${id}" tidak ditemukan.`);
    return region;
  }

  list(): Region[] {
    return [...this.regions.values()];
  }

  setStatus(id: string, status: RegionStatus): Region {
    const next: Region = { ...this.get(id), status };
    this.regions.set(id, next);
    return next;
  }

  markReplicated(id: string, at = new Date().toISOString()): Region {
    const next: Region = { ...this.get(id), replicatedAt: at };
    this.regions.set(id, next);
    return next;
  }

  /** Region terdekat dari titik geografis, hanya yang sehat bila diminta. */
  nearest(point: GeoPoint, healthyOnly = false): Region | undefined {
    let best: Region | undefined;
    let bestDistance = Number.POSITIVE_INFINITY;
    for (const region of this.regions.values()) {
      if (healthyOnly && region.status !== 'healthy') continue;
      if (region.latitude === undefined || region.longitude === undefined) continue;
      const distance = distanceKm(point, { latitude: region.latitude, longitude: region.longitude });
      if (distance < bestDistance) {
        best = region;
        bestDistance = distance;
      }
    }
    return best;
  }

  /** Menandai region gagal dan mempromosikan kandidat sehat berikutnya. */
  failover(fromId: string): Region | undefined {
    this.setStatus(fromId, 'offline');
    const candidates = this.list()
      .filter((region) => region.id !== fromId && region.status !== 'offline')
      .sort((a, b) => (a.priority ?? 100) - (b.priority ?? 100) || a.id.localeCompare(b.id));
    const next = candidates[0];
    return next === undefined ? undefined : this.setStatus(next.id, 'healthy');
  }

  /** Apakah jumlah region sehat memenuhi `minReplicas`. */
  hasQuorum(): boolean {
    return this.list().filter((region) => region.status === 'healthy').length >= this.policy.minReplicas;
  }

  /** Apakah replikasi region masih dalam batas lag kebijakan. */
  isReplicationFresh(region: Region, now = new Date()): boolean {
    if (region.replicatedAt === undefined) return false;
    const replicated = new Date(region.replicatedAt).getTime();
    if (Number.isNaN(replicated)) return false;
    return now.getTime() - replicated <= this.policy.maxLagMs;
  }
}
