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
  /** Time before an open circuit allows a trial call. Default `30_000`. */
  resetTimeoutMs?: number;
  now?: () => number;
}

export class CircuitOpenError extends Error {
  constructor() {
    super('Circuit breaker is open.');
    this.name = 'CircuitOpenError';
  }
}

export class CircuitBreaker {
  private stateValue: CircuitState = 'closed';
  private failures = 0;
  private successes = 0;
  private openedAt = 0;
  private readonly failureThreshold: number;
  private readonly successThreshold: number;
  private readonly resetTimeoutMs: number;
  private readonly now: () => number;

  constructor(options: CircuitOptions = {}) {
    this.failureThreshold = Math.max(1, options.failureThreshold ?? 5);
    this.successThreshold = Math.max(1, options.successThreshold ?? 1);
    this.resetTimeoutMs = Math.max(0, options.resetTimeoutMs ?? 30_000);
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

  /** Runs `operation` through the breaker, falling back when it fails. */
  async execute<T>(operation: () => Promise<T> | T, fallback?: () => Promise<T> | T): Promise<T> {
    if (this.state() === 'open') {
      if (fallback !== undefined) return fallback();
      throw new CircuitOpenError();
    }
    try {
      const result = await operation();
      this.onSuccess();
      return result;
    } catch (error) {
      this.onFailure();
      if (fallback !== undefined) return fallback();
      throw error;
    }
  }

  reset(): void {
    this.stateValue = 'closed';
    this.failures = 0;
    this.successes = 0;
    this.openedAt = 0;
  }

  private onSuccess(): void {
    if (this.stateValue === 'half-open') {
      this.successes += 1;
      if (this.successes >= this.successThreshold) this.reset();
      return;
    }
    this.failures = 0;
  }

  private onFailure(): void {
    this.failures += 1;
    if (this.stateValue === 'half-open' || this.failures >= this.failureThreshold) {
      this.stateValue = 'open';
      this.openedAt = this.now();
      this.successes = 0;
    }
  }
}

export function createCircuitBreaker(options: CircuitOptions = {}): CircuitBreaker {
  return new CircuitBreaker(options);
}
