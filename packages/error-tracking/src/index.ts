/**
 * @quoravel/error-tracking
 *
 * Groups captured errors by fingerprint, counts occurrences and keeps the
 * first/last seen timestamps plus the latest stack and context.
 */

export interface ErrorContext {
  [key: string]: unknown;
}

export interface ErrorEntry {
  fingerprint: string;
  name: string;
  message: string;
  stack: string | undefined;
  occurrences: number;
  firstSeenAt: number;
  lastSeenAt: number;
  context: ErrorContext;
}

export interface ErrorTrackerOptions {
  now?: () => number;
  /** Maximum distinct fingerprints kept. Default `100`. */
  capacity?: number;
  /** Receives the updated entry on every capture. */
  onCapture?: (entry: ErrorEntry) => void;
}

/** Normalises any thrown value into an `Error`. */
export function toError(value: unknown): Error {
  if (value instanceof Error) return value;
  if (typeof value === 'string') return new Error(value);
  try {
    return new Error(JSON.stringify(value));
  } catch {
    return new Error(String(value));
  }
}

/** Stable identity for an error: name + message + first stack frame. */
export function fingerprintError(value: unknown): string {
  const error = toError(value);
  const frame = error.stack?.split('\n')[1]?.trim() ?? '';
  return `${error.name}: ${error.message} @ ${frame}`;
}

export class ErrorTracker {
  private readonly entries = new Map<string, ErrorEntry>();
  private readonly now: () => number;
  private readonly capacity: number;
  private readonly onCapture: ((entry: ErrorEntry) => void) | undefined;

  constructor(options: ErrorTrackerOptions = {}) {
    this.now = options.now ?? (() => Date.now());
    this.capacity = Math.max(1, options.capacity ?? 100);
    this.onCapture = options.onCapture;
  }

  /** Records `value`, merging it into the entry with the same fingerprint. */
  capture(value: unknown, context: ErrorContext = {}): ErrorEntry {
    const error = toError(value);
    const fingerprint = fingerprintError(error);
    const at = this.now();
    const existing = this.entries.get(fingerprint);

    if (existing !== undefined) {
      existing.occurrences += 1;
      existing.lastSeenAt = at;
      existing.stack = error.stack ?? existing.stack;
      existing.context = { ...existing.context, ...context };
      this.onCapture?.(this.copy(existing));
      return this.copy(existing);
    }

    const entry: ErrorEntry = {
      fingerprint,
      name: error.name,
      message: error.message,
      stack: error.stack,
      occurrences: 1,
      firstSeenAt: at,
      lastSeenAt: at,
      context: { ...context },
    };
    this.entries.set(fingerprint, entry);
    this.trim();
    this.onCapture?.(this.copy(entry));
    return this.copy(entry);
  }

  get(fingerprint: string): ErrorEntry | undefined {
    const entry = this.entries.get(fingerprint);
    return entry === undefined ? undefined : this.copy(entry);
  }

  /** Entries sorted by most recently seen first. */
  list(): ErrorEntry[] {
    return [...this.entries.values()]
      .map((entry) => this.copy(entry))
      .sort((a, b) => b.lastSeenAt - a.lastSeenAt);
  }

  clear(): void {
    this.entries.clear();
  }

  private trim(): void {
    while (this.entries.size > this.capacity) {
      let oldestKey: string | undefined;
      let oldestAt = Infinity;
      for (const [key, entry] of this.entries) {
        if (entry.lastSeenAt < oldestAt) {
          oldestAt = entry.lastSeenAt;
          oldestKey = key;
        }
      }
      if (oldestKey === undefined) return;
      this.entries.delete(oldestKey);
    }
  }

  private copy(entry: ErrorEntry): ErrorEntry {
    return { ...entry, context: { ...entry.context } };
  }
}

export function createErrorTracker(options: ErrorTrackerOptions = {}): ErrorTracker {
  return new ErrorTracker(options);
}
