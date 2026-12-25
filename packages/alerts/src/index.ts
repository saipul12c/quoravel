/**
 * @quoravel/alerts
 *
 * Alert management: raise alerts with a severity, deduplicate them by key,
 * move them through `active` → `acknowledged` → `resolved` and notify
 * subscribers on every change.
 */

export type AlertSeverity = 'info' | 'warning' | 'error' | 'critical';

export type AlertStatus = 'active' | 'acknowledged' | 'resolved';

export interface AlertInput {
  title: string;
  message?: string;
  severity?: AlertSeverity;
  /** Alerts with the same key are deduplicated. Defaults to the title. */
  key?: string;
  source?: string;
  metadata?: Record<string, unknown>;
}

export interface Alert {
  id: string;
  key: string;
  title: string;
  message: string | undefined;
  severity: AlertSeverity;
  status: AlertStatus;
  source: string | undefined;
  metadata: Record<string, unknown>;
  createdAt: number;
  updatedAt: number;
  occurrences: number;
  resolvedAt: number | undefined;
}

export type AlertListener = (alert: Alert) => void;

function cloneMetadataValue(value: unknown, seen = new WeakMap<object, unknown>()): unknown {
  if (value === null || typeof value !== 'object') return value;
  const cached = seen.get(value);
  if (cached !== undefined) return cached;
  if (value instanceof Date) return new Date(value);
  if (Array.isArray(value)) {
    const copy: unknown[] = [];
    seen.set(value, copy);
    for (const item of value) copy.push(cloneMetadataValue(item, seen));
    return copy;
  }
  const prototype = Object.getPrototypeOf(value);
  if (prototype !== Object.prototype && prototype !== null) return value;
  const copy: Record<string, unknown> = {};
  seen.set(value, copy);
  for (const [key, item] of Object.entries(value)) copy[key] = cloneMetadataValue(item, seen);
  return copy;
}

export interface AlertManagerOptions {
  now?: () => number;
}

export class AlertManager {
  private readonly alerts = new Map<string, Alert>();
  private readonly listeners: AlertListener[] = [];
  private readonly now: () => number;
  private nextId = 1;

  constructor(options: AlertManagerOptions = {}) {
    this.now = options.now ?? (() => Date.now());
  }

  /** Raises an alert, or bumps the existing one with the same key. */
  raise(input: AlertInput): Alert {
    const key = input.key ?? input.title;
    const existing = this.alerts.get(key);
    if (existing !== undefined && existing.status !== 'resolved') {
      existing.occurrences += 1;
      existing.updatedAt = this.now();
      this.emit(existing);
      return this.copy(existing);
    }

    const at = this.now();
    const alert: Alert = {
      id: `alert-${this.nextId++}`,
      key,
      title: input.title,
      message: input.message ?? undefined,
      severity: input.severity ?? 'warning',
      status: 'active',
      source: input.source ?? undefined,
      metadata: cloneMetadataValue(input.metadata ?? {}) as Record<string, unknown>,
      createdAt: at,
      updatedAt: at,
      occurrences: 1,
      resolvedAt: undefined,
    };
    this.alerts.set(key, alert);
    this.emit(alert);
    return this.copy(alert);
  }

  acknowledge(key: string): boolean {
    return this.transition(key, 'acknowledged');
  }

  resolve(key: string): boolean {
    const alert = this.alerts.get(key);
    if (alert === undefined || alert.status === 'resolved') return false;
    const at = this.now();
    alert.status = 'resolved';
    alert.resolvedAt = at;
    alert.updatedAt = at;
    this.emit(alert);
    return true;
  }

  /** Alerts that are not resolved yet. */
  active(): Alert[] {
    return this.list().filter((alert) => alert.status !== 'resolved');
  }

  /** Every known alert, most recently updated first. */
  list(): Alert[] {
    return [...this.alerts.values()]
      .map((alert) => this.copy(alert))
      .sort((a, b) => b.updatedAt - a.updatedAt);
  }

  subscribe(listener: AlertListener): () => void {
    this.listeners.push(listener);
    return () => {
      const index = this.listeners.indexOf(listener);
      if (index >= 0) this.listeners.splice(index, 1);
    };
  }

  clear(): void {
    this.alerts.clear();
    this.listeners.length = 0;
  }

  private transition(key: string, status: AlertStatus): boolean {
    const alert = this.alerts.get(key);
    if (alert === undefined || alert.status === 'resolved') return false;
    alert.status = status;
    alert.updatedAt = this.now();
    this.emit(alert);
    return true;
  }

  private emit(alert: Alert): void {
    const snapshot = this.copy(alert);
    for (const listener of [...this.listeners]) listener(snapshot);
  }

  private copy(alert: Alert): Alert {
    return { ...alert, metadata: cloneMetadataValue(alert.metadata) as Record<string, unknown> };
  }
}

export function createAlertManager(options: AlertManagerOptions = {}): AlertManager {
  return new AlertManager(options);
}
