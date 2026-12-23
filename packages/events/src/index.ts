/**
 * @quoravel/events
 *
 * Small, dependency-free event dispatcher:
 * - listeners run in priority order (lower first), then registration order;
 * - `once` listeners remove themselves before running;
 * - wildcard patterns: `user.*` matches one segment, `user.**` matches the rest;
 * - `emitSafe` collects listener errors instead of aborting the chain.
 */

export interface EventEnvelope<T = unknown> {
  readonly name: string;
  readonly payload: T;
  readonly timestamp: number;
  /** Monotonic emission counter, useful for tracing. */
  readonly sequence: number;
}

export type EventListener<T = unknown> = (
  payload: T,
  envelope: EventEnvelope<T>,
) => void | Promise<void>;

export interface ListenOptions {
  /** Lower runs first. Default `10`. */
  priority?: number;
  /** Remove the listener after its first invocation. */
  once?: boolean;
}

export interface Subscription {
  readonly active: boolean;
  unsubscribe(): void;
}

interface ListenerEntry {
  pattern: string;
  listener: EventListener;
  priority: number;
  once: boolean;
  order: number;
  removed: boolean;
}

const DEFAULT_PRIORITY = 10;

/** Matches an event name against a pattern with `*` and `**` segments. */
export function matchesEvent(pattern: string, event: string): boolean {
  if (pattern === '*' || pattern === event) return true;

  const patternParts = pattern.split('.');
  const eventParts = event.split('.');

  for (let i = 0; i < patternParts.length; i++) {
    const part = patternParts[i]!;
    if (part === '**') return true;
    if (part === '*') {
      if (eventParts[i] === undefined) return false;
      continue;
    }
    if (part !== eventParts[i]) return false;
  }

  return patternParts.length === eventParts.length;
}

export class EventDispatcher {
  private readonly entries: ListenerEntry[] = [];
  private nextOrder = 1;
  private emitSequence = 0;

  /**
   * Registers a listener for one or more event patterns.
   * Returns a subscription that can be cancelled.
   */
  on<T = unknown>(
    event: string | string[],
    listener: EventListener<T>,
    options: ListenOptions = {},
  ): Subscription {
    const patterns = Array.isArray(event) ? event : [event];
    const created: ListenerEntry[] = [];

    for (const pattern of patterns) {
      if (!pattern.trim()) throw new Error('Nama event tidak boleh kosong.');
      const entry: ListenerEntry = {
        pattern,
        listener: listener as EventListener,
        priority: options.priority ?? DEFAULT_PRIORITY,
        once: options.once ?? false,
        order: this.nextOrder++,
        removed: false,
      };
      this.entries.push(entry);
      created.push(entry);
    }

    return {
      get active() {
        return created.some((entry) => !entry.removed);
      },
      unsubscribe: () => {
        for (const entry of created) entry.removed = true;
      },
    };
  }

  /** Registers a listener that runs at most once. */
  once<T = unknown>(
    event: string | string[],
    listener: EventListener<T>,
    options: Omit<ListenOptions, 'once'> = {},
  ): Subscription {
    return this.on(event, listener, { ...options, once: true });
  }

  /** Removes matching listeners. Without arguments, removes everything. */
  off(event?: string, listener?: EventListener): this {
    for (const entry of this.entries) {
      if (event !== undefined && entry.pattern !== event) continue;
      if (listener !== undefined && entry.listener !== listener) continue;
      entry.removed = true;
    }
    return this;
  }

  /**
   * Emits an event and awaits every listener sequentially.
   * Returns how many listeners handled it.
   */
  async emit<T = unknown>(event: string, payload: T): Promise<number> {
    const matching = this.matching(event);
    const envelope: EventEnvelope<T> = {
      name: event,
      payload,
      timestamp: Date.now(),
      sequence: ++this.emitSequence,
    };

    let handled = 0;
    for (const entry of matching) {
      if (entry.removed) continue;
      if (entry.once) entry.removed = true;
      await entry.listener(payload, envelope);
      handled++;
    }

    this.prune();
    return handled;
  }

  /**
   * Like `emit`, but listener errors are collected instead of thrown.
   */
  async emitSafe<T = unknown>(
    event: string,
    payload: T,
  ): Promise<{ handled: number; errors: unknown[] }> {
    const matching = this.matching(event);
    const envelope: EventEnvelope<T> = {
      name: event,
      payload,
      timestamp: Date.now(),
      sequence: ++this.emitSequence,
    };
    const errors: unknown[] = [];
    let handled = 0;

    for (const entry of matching) {
      if (entry.removed) continue;
      if (entry.once) entry.removed = true;
      try {
        await entry.listener(payload, envelope);
        handled++;
      } catch (error) {
        errors.push(error);
      }
    }

    this.prune();
    return { handled, errors };
  }

  /** Emits without awaiting listeners (fire and forget). Errors are surfaced. */
  dispatch<T = unknown>(event: string, payload: T): void {
    void this.emit(event, payload).catch((error: unknown) => {
      console.error(`[quoravel/events] listener gagal untuk "${event}":`, error);
    });
  }

  hasListeners(event: string): boolean {
    return this.entries.some((entry) => !entry.removed && matchesEvent(entry.pattern, event));
  }

  listenerCount(event: string): number {
    return this.entries.filter((entry) => !entry.removed && matchesEvent(entry.pattern, event)).length;
  }

  /** Removes every listener. */
  clear(): void {
    this.entries.length = 0;
  }

  private matching(event: string): ListenerEntry[] {
    return this.entries
      .filter((entry) => !entry.removed && matchesEvent(entry.pattern, event))
      .sort((a, b) => a.priority - b.priority || a.order - b.order);
  }

  private prune(): void {
    for (let i = this.entries.length - 1; i >= 0; i--) {
      if (this.entries[i]!.removed) this.entries.splice(i, 1);
    }
  }
}

export function createEvents(): EventDispatcher {
  return new EventDispatcher();
}
