/**
 * @quoravel/retry
 *
 * Retry policies with exponential backoff, jitter, and abort support.
 * Delay computation is pure; `retry` uses the global `setTimeout`.
 */

/** `true` retries with the computed delay, `false` stops, a number overrides the delay. */
export type RetryDecision = boolean | number;

export interface RetryOptions {
  /** Maximum attempts including the first. Default 3. */
  attempts?: number;
  /** Base delay in milliseconds. Default 100. */
  baseDelay?: number;
  /** Upper bound for a single delay. Default 30_000. */
  maxDelay?: number;
  /** Backoff multiplier. Default 2. */
  factor?: number;
  /** Full jitter when true, deterministic backoff when false. Default true. */
  jitter?: boolean;
  /** Decide whether to retry a failure; a number overrides the delay. */
  shouldRetry?: (error: unknown, attempt: number) => RetryDecision;
  onRetry?: (error: unknown, attempt: number, delay: number) => void;
  signal?: AbortSignal;
  /** Custom sleep, useful in tests. */
  sleep?: (ms: number, signal?: AbortSignal) => Promise<void>;
}

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(signal.reason);
      return;
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = (): void => {
      clearTimeout(timer);
      reject(signal?.reason);
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

function validateDelayOptions(options: RetryOptions): void {
  const base = options.baseDelay ?? 100;
  const max = options.maxDelay ?? 30_000;
  const factor = options.factor ?? 2;
  if (!Number.isFinite(base) || base < 0) throw new RangeError('baseDelay harus berupa angka finite non-negatif.');
  if (!Number.isFinite(max) || max < 0) throw new RangeError('maxDelay harus berupa angka finite non-negatif.');
  if (!Number.isFinite(factor) || factor <= 0) throw new RangeError('factor harus berupa angka finite positif.');
}

/** Exponential backoff for the given failed attempt (1-based). */
export function computeDelay(attempt: number, options: RetryOptions = {}): number {
  if (!Number.isSafeInteger(attempt) || attempt < 1) throw new RangeError('attempt harus bilangan bulat positif.');
  validateDelayOptions(options);
  const base = options.baseDelay ?? 100;
  const max = options.maxDelay ?? 30_000;
  const factor = options.factor ?? 2;
  const exponential = Math.min(max, base * factor ** Math.max(0, attempt - 1));
  if (options.jitter === false) return exponential;
  return Math.round(Math.random() * exponential);
}

/** Runs `operation` until it succeeds, attempts run out, or the signal aborts. */
export async function retry<T>(
  operation: (attempt: number) => Promise<T>,
  options: RetryOptions = {},
): Promise<T> {
  const attempts = options.attempts ?? 3;
  if (!Number.isSafeInteger(attempts) || attempts < 1) {
    throw new RangeError('attempts harus bilangan bulat positif.');
  }
  validateDelayOptions(options);
  const wait = options.sleep ?? sleep;
  let lastError: unknown;

  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      return await operation(attempt);
    } catch (error) {
      lastError = error;
      if (attempt === attempts || options.signal?.aborted) break;
      const decision = options.shouldRetry ? options.shouldRetry(error, attempt) : true;
      if (decision === false) break;
      const delay = typeof decision === 'number' ? decision : computeDelay(attempt, options);
      if (!Number.isFinite(delay) || delay < 0) throw new RangeError('Delay retry harus berupa angka finite non-negatif.');
      options.onRetry?.(error, attempt, delay);
      await wait(delay, options.signal);
    }
  }

  throw lastError;
}
