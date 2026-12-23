/**
 * @quoravel/circuit-breaker
 *
 * Failure-isolating circuit breaker with closed/open/half-open states.
 * Time comes from an injectable clock so behaviour is deterministic in tests.
 */

export type CircuitState = 'closed' | 'open' | 'half-open';

export interface CircuitBreakerOptions {
  /** Consecutive failures before opening. Default 5. */
  failureThreshold?: number;
  /** Consecutive successes in half-open before closing. Default 2. */
  successThreshold?: number;
  /** Time in milliseconds the circuit stays open. Default 30_000. */
  resetTimeout?: number;
  /** Called on every state transition. */
  onStateChange?: (from: CircuitState, to: CircuitState) => void;
  now?: () => number;
}

export class CircuitOpenError extends Error {
  constructor(public readonly retryAt: number) {
    super('Circuit breaker is open.');
    this.name = 'CircuitOpenError';
  }
}

export class CircuitBreaker {
  private state: CircuitState = 'closed';
  private failures = 0;
  private successes = 0;
  private openedAt = 0;
  private readonly failureThreshold: number;
  private readonly successThreshold: number;
  private readonly resetTimeout: number;
  private readonly onStateChange: ((from: CircuitState, to: CircuitState) => void) | undefined;
  private readonly now: () => number;

  constructor(options: CircuitBreakerOptions = {}) {
    this.failureThreshold = options.failureThreshold ?? 5;
    this.successThreshold = options.successThreshold ?? 2;
    this.resetTimeout = options.resetTimeout ?? 30_000;
    this.onStateChange = options.onStateChange;
    this.now = options.now ?? Date.now;
  }

  /** Current state, promoting `open` to `half-open` once the timeout elapsed. */
  get currentState(): CircuitState {
    if (this.state === 'open' && this.now() - this.openedAt >= this.resetTimeout) {
      this.transition('half-open');
    }
    return this.state;
  }

  get isOpen(): boolean {
    return this.currentState === 'open';
  }

  /** Runs `operation` when allowed, recording its outcome. */
  async execute<T>(operation: () => Promise<T>): Promise<T> {
    if (this.currentState === 'open') {
      throw new CircuitOpenError(this.openedAt + this.resetTimeout);
    }
    try {
      const result = await operation();
      this.recordSuccess();
      return result;
    } catch (error) {
      this.recordFailure();
      throw error;
    }
  }

  recordSuccess(): void {
    if (this.state === 'half-open') {
      this.successes += 1;
      if (this.successes >= this.successThreshold) this.close();
      return;
    }
    this.failures = 0;
  }

  recordFailure(): void {
    this.failures += 1;
    if (this.state === 'half-open' || this.failures >= this.failureThreshold) this.open();
  }

  /** Forces the circuit closed and clears counters. */
  reset(): void {
    this.failures = 0;
    this.successes = 0;
    this.transition('closed');
  }

  private open(): void {
    this.openedAt = this.now();
    this.successes = 0;
    this.transition('open');
  }

  private close(): void {
    this.failures = 0;
    this.successes = 0;
    this.transition('closed');
  }

  private transition(next: CircuitState): void {
    if (this.state === next) return;
    const previous = this.state;
    this.state = next;
    this.onStateChange?.(previous, next);
  }
}
