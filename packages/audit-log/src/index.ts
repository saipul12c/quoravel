/**
 * @quoravel/audit-log
 *
 * Audit trail: append-only entries, redaction of sensitive metadata and
 * queryable filters. Storage is in memory; implement AuditSink to ship
 * entries to a database or log aggregator.
 */

export type AuditOutcome = 'success' | 'failure' | 'denied';

export interface AuditActor {
  id: string;
  type?: string;
}

export interface AuditTarget {
  type: string;
  id: string;
}

export interface AuditEvent {
  action: string;
  actor: AuditActor;
  target?: AuditTarget;
  outcome?: AuditOutcome;
  metadata?: Record<string, unknown>;
  timestamp?: number;
}

export interface AuditEntry {
  id: string;
  sequence: number;
  action: string;
  actor: AuditActor;
  target: AuditTarget | null;
  outcome: AuditOutcome;
  metadata: Record<string, unknown>;
  timestamp: number;
}

export interface AuditQuery {
  actorId?: string;
  action?: string;
  outcome?: AuditOutcome;
  since?: number;
  until?: number;
  limit?: number;
}

export interface AuditSink {
  append(entry: AuditEntry): void | Promise<void>;
}

const SENSITIVE_KEY_PATTERN = /password|secret|token|api[-_]?key|credential|authorization/i;

function redactValue(key: string, value: unknown): unknown {
  if (SENSITIVE_KEY_PATTERN.test(key)) return '[REDACTED]';
  if (Array.isArray(value)) return value.map((item) => redactValue('', item));
  if (typeof value === 'object' && value !== null) {
    return redactMetadata(value as Record<string, unknown>);
  }
  return value;
}

/** Recursively redacts sensitive keys in objects and arrays. */
export function redactMetadata(metadata: Record<string, unknown>): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(metadata)) {
    result[key] = redactValue(key, value);
  }
  return result;
}

function cloneEntry(entry: AuditEntry): AuditEntry {
  return {
    ...entry,
    actor: { ...entry.actor },
    target: entry.target ? { ...entry.target } : null,
    metadata: redactMetadata(entry.metadata),
  };
}

function randomId(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return [...bytes].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

export class AuditLogger {
  private readonly entries: AuditEntry[] = [];
  private readonly sinks: AuditSink[];
  private sequence = 0;

  constructor(sinks: AuditSink[] = []) {
    this.sinks = [...sinks];
  }

  addSink(sink: AuditSink): void {
    this.sinks.push(sink);
  }

  async record(event: AuditEvent): Promise<AuditEntry> {
    const entry: AuditEntry = {
      id: randomId(),
      sequence: (this.sequence += 1),
      action: event.action,
      actor: { ...event.actor },
      target: event.target ?? null,
      outcome: event.outcome ?? 'success',
      metadata: redactMetadata(event.metadata ?? {}),
      timestamp: event.timestamp ?? Date.now(),
    };
    this.entries.push(cloneEntry(entry));
    for (const sink of this.sinks) await sink.append(cloneEntry(entry));
    return cloneEntry(entry);
  }

  query(filter: AuditQuery = {}): AuditEntry[] {
    let result = this.entries.filter((entry) => {
      if (filter.actorId !== undefined && entry.actor.id !== filter.actorId) return false;
      if (filter.action !== undefined && entry.action !== filter.action) return false;
      if (filter.outcome !== undefined && entry.outcome !== filter.outcome) return false;
      if (filter.since !== undefined && entry.timestamp < filter.since) return false;
      if (filter.until !== undefined && entry.timestamp > filter.until) return false;
      return true;
    });
    if (filter.limit !== undefined && filter.limit > 0) result = result.slice(-filter.limit);
    return result.map(cloneEntry);
  }

  count(): number {
    return this.entries.length;
  }

  /** Serializes every entry as newline-delimited JSON. */
  toJSONL(): string {
    return this.entries.map((entry) => JSON.stringify(entry)).join('\n');
  }
}

export function createAuditLogger(sinks: AuditSink[] = []): AuditLogger {
  return new AuditLogger(sinks);
}
