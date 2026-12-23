/**
 * @quoravel/health
 *
 * Health check registry: named checks report a status, the registry runs them
 * and aggregates the result into a single report (`healthy`, `degraded` or
 * `unhealthy`).
 */

export type HealthStatus = 'healthy' | 'degraded' | 'unhealthy';

export interface CheckOutcome {
  status: HealthStatus;
  message?: string;
  details?: Record<string, unknown>;
}

export interface HealthCheckResult {
  name: string;
  status: HealthStatus;
  message: string | undefined;
  details: Record<string, unknown>;
  durationMs: number;
}

export interface HealthReport {
  status: HealthStatus;
  checks: HealthCheckResult[];
  checkedAt: number;
  durationMs: number;
}

/** A check may return a status, a boolean (`true` = healthy) or an outcome. */
export type HealthCheck = () =>
  | HealthStatus
  | boolean
  | CheckOutcome
  | Promise<HealthStatus | boolean | CheckOutcome>;

export interface HealthOptions {
  now?: () => number;
}

function normalize(outcome: HealthStatus | boolean | CheckOutcome): CheckOutcome {
  if (typeof outcome === 'boolean') return { status: outcome ? 'healthy' : 'unhealthy' };
  if (typeof outcome === 'string') return { status: outcome };
  return outcome;
}

/** Worst status wins: any `unhealthy` makes the report unhealthy. */
export function aggregateStatus(results: HealthCheckResult[]): HealthStatus {
  let status: HealthStatus = 'healthy';
  for (const result of results) {
    if (result.status === 'unhealthy') return 'unhealthy';
    if (result.status === 'degraded') status = 'degraded';
  }
  return status;
}

export class HealthRegistry {
  private readonly checks = new Map<string, HealthCheck>();
  private readonly now: () => number;

  constructor(options: HealthOptions = {}) {
    this.now = options.now ?? (() => Date.now());
  }

  /** Registers a check; returns a function that unregisters it. */
  register(name: string, check: HealthCheck): () => void {
    this.checks.set(name, check);
    return () => this.checks.delete(name);
  }

  unregister(name: string): boolean {
    return this.checks.delete(name);
  }

  has(name: string): boolean {
    return this.checks.has(name);
  }

  /** Runs every check sequentially; a throwing check counts as unhealthy. */
  async run(): Promise<HealthReport> {
    const checkedAt = this.now();
    const results: HealthCheckResult[] = [];
    for (const [name, check] of this.checks) {
      const startedAt = this.now();
      let outcome: CheckOutcome;
      try {
        outcome = normalize(await check());
      } catch (error) {
        outcome = { status: 'unhealthy', message: error instanceof Error ? error.message : String(error) };
      }
      results.push({
        name,
        status: outcome.status,
        message: outcome.message ?? undefined,
        details: outcome.details ?? {},
        durationMs: this.now() - startedAt,
      });
    }
    return { status: aggregateStatus(results), checks: results, checkedAt, durationMs: this.now() - checkedAt };
  }
}

export function createHealthRegistry(options: HealthOptions = {}): HealthRegistry {
  return new HealthRegistry(options);
}
