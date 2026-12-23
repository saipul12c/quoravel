/**
 * @quoravel/resilience
 *
 * Resilience policies for unreliable operations: retry with exponential
 * backoff, a circuit breaker and optional fallbacks.
 */

export interface RetryInfo {
  attempt: number;
  error: unknown;
  delayMs: number;
}

export interface RetryOptions {
  /** Maximum retries after the first attempt. Default `3`. */
  retries?: number;
  baseDelayMs?: number;
  maxDelayMs?: number;
  /** Randomise the delay between 0 and the computed value. Default `false`. */
  jitter?: boolean;
  shouldRetry?: (error: unknown, attempt: number) => boolean;
  onRetry?: (info: RetryInfo) => void;
  /** Delay override, useful in tests. */
  sleep?: (ms: number) => Promise<void>;
}

const defaultSleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

/** Runs `operation`, retrying failures with exponential backoff. */
export async function retry<T>(operation: () => Promise<T> | T, options: RetryOptions = {}): Promise<T> {
  const retries = Math.max(0, options.retries ?? 3);
  const baseDelayMs = Math.max(0, options.baseDelayMs ?? 100);
  const maxDelayMs = Math.max(baseDelayMs, options.maxDelayMs ?? 10_000);
  const sleep = options.sleep ?? defaultSleep;

  let attempt = 0;
  for (;;) {
    try {
      return await operation();
    } catch (error) {
      if (attempt >= retries) throw error;
      if (options.shouldRetry !== undefined && !options.shouldRetry(error, attempt + 1)) throw error;
      attempt += 1;
      const rawDelay = Math.min(maxDelayMs, baseDelayMs * 2 ** (attempt - 1));
      const delayMs = options.jitter === true ? Math.floor(Math.random() * rawDelay) : rawDelay;
      options.onRetry?.({ attempt, error, delayMs });
      await sleep(delayMs);
    }
  }
}

export type CircuitState = 'closed' | 'open' | 'half-open';

export interface CircuitOptions {
  /** Consecutive failures that open the circuit. Default `5`. */
  failureThreshold?: number;
  /** Successes in half-open that close it again. Default `1`. */
  successThreshold?: number;
  /** Maximum concurrent half-open probes. Default `1`. */
  halfOpenMaxProbes?: number;
  /** Time before an open circuit allows a trial call. Default `30_000`. */
  resetTimeoutMs?: number;
  now?: () => number;
}

export class CircuitOpenError extends Error {
  constructor() {
    super('Circuit breaker is open or its half-open probe limit is reached.');
    this.name = 'CircuitOpenError';
  }
}

export class CircuitBreaker {
  private stateValue: CircuitState = 'closed';
  private failures = 0;
  private successes = 0;
  private openedAt = 0;
  private halfOpenInFlight = 0;
  private readonly failureThreshold: number;
  private readonly successThreshold: number;
  private readonly halfOpenMaxProbes: number;
  private readonly resetTimeoutMs: number;
  private readonly now: () => number;

  constructor(options: CircuitOptions = {}) {
    this.failureThreshold = options.failureThreshold ?? 5;
    this.successThreshold = options.successThreshold ?? 1;
    this.halfOpenMaxProbes = options.halfOpenMaxProbes ?? 1;
    this.resetTimeoutMs = options.resetTimeoutMs ?? 30_000;
    if (!Number.isInteger(this.failureThreshold) || this.failureThreshold < 1) throw new RangeError('failureThreshold must be a positive integer.');
    if (!Number.isInteger(this.successThreshold) || this.successThreshold < 1) throw new RangeError('successThreshold must be a positive integer.');
    if (!Number.isInteger(this.halfOpenMaxProbes) || this.halfOpenMaxProbes < 1) throw new RangeError('halfOpenMaxProbes must be a positive integer.');
    if (!Number.isFinite(this.resetTimeoutMs) || this.resetTimeoutMs < 0) throw new RangeError('resetTimeoutMs must be a non-negative finite number.');
    this.now = options.now ?? (() => Date.now());
  }

  /** Current state; an open circuit becomes half-open after the timeout. */
  state(): CircuitState {
    if (this.stateValue === 'open' && this.now() - this.openedAt >= this.resetTimeoutMs) {
      this.stateValue = 'half-open';
      this.successes = 0;
    }
    return this.stateValue;
  }

  /** Runs `operation` through the breaker, falling back when it fails or is blocked. */
  async execute<T>(operation: () => Promise<T> | T, fallback?: () => Promise<T> | T): Promise<T> {
    const state = this.state();
    if (state === 'open') {
      if (fallback !== undefined) return fallback();
      throw new CircuitOpenError();
    }
    const isProbe = state === 'half-open';
    if (isProbe) {
      if (this.halfOpenInFlight >= this.halfOpenMaxProbes) {
        if (fallback !== undefined) return fallback();
        throw new CircuitOpenError();
      }
      this.halfOpenInFlight += 1;
    }
    try {
      const result = await operation();
      this.onSuccess();
      return result;
    } catch (error) {
      this.onFailure();
      if (fallback !== undefined) return fallback();
      throw error;
    } finally {
      if (isProbe) this.halfOpenInFlight -= 1;
    }
  }

  reset(): void {
    this.stateValue = 'closed';
    this.failures = 0;
    this.successes = 0;
    this.openedAt = 0;
    this.halfOpenInFlight = 0;
  }

  private onSuccess(): void {
    if (this.stateValue === 'half-open') {
      this.successes += 1;
      if (this.successes >= this.successThreshold) this.reset();
      return;
    }
    if (this.stateValue === 'closed') this.failures = 0;
  }

  private onFailure(): void {
    if (this.stateValue === 'half-open' || (this.stateValue === 'closed' && ++this.failures >= this.failureThreshold)) {
      this.stateValue = 'open';
      this.openedAt = this.now();
      this.successes = 0;
    }
  }
}

export function createCircuitBreaker(options: CircuitOptions = {}): CircuitBreaker {
  return new CircuitBreaker(options);
}
