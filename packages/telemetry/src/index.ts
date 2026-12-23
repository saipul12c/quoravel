/**
 * @quoravel/telemetry
 *
 * Dependency-free telemetry collection: counters, gauges and histograms are
 * kept in memory, can be summarised and can be streamed to a sink callback.
 */

export type AttributeValue = string | number | boolean;

export type MetricKind = 'counter' | 'gauge' | 'histogram';

export interface MetricRecord {
  name: string;
  kind: MetricKind;
  value: number;
  attributes: Record<string, AttributeValue>;
  at: number;
}

export interface HistogramSummary {
  count: number;
  sum: number;
  min: number;
  max: number;
  mean: number;
}

export interface TelemetryOptions {
  /** Clock override, useful in tests. */
  now?: () => number;
  /** Receives every record as it is collected. */
  onRecord?: (record: MetricRecord) => void;
  /** Maximum records kept in memory. Default `1000`. */
  capacity?: number;
}

export class Telemetry {
  private readonly records: MetricRecord[] = [];
  private readonly now: () => number;
  private readonly onRecord: ((record: MetricRecord) => void) | undefined;
  private readonly capacity: number;

  constructor(options: TelemetryOptions = {}) {
    this.now = options.now ?? (() => Date.now());
    this.onRecord = options.onRecord;
    this.capacity = Math.max(1, options.capacity ?? 1000);
  }

  counter(name: string, value = 1, attributes: Record<string, AttributeValue> = {}): void {
    this.record({ name, kind: 'counter', value, attributes, at: this.now() });
  }

  gauge(name: string, value: number, attributes: Record<string, AttributeValue> = {}): void {
    this.record({ name, kind: 'gauge', value, attributes, at: this.now() });
  }

  histogram(name: string, value: number, attributes: Record<string, AttributeValue> = {}): void {
    this.record({ name, kind: 'histogram', value, attributes, at: this.now() });
  }

  /** Aggregates histogram samples recorded for `name`. */
  summarize(name: string): HistogramSummary | undefined {
    const values = this.records
      .filter((record) => record.name === name && record.kind === 'histogram')
      .map((record) => record.value);
    if (values.length === 0) return undefined;
    let sum = 0;
    let min = Infinity;
    let max = -Infinity;
    for (const value of values) {
      sum += value;
      if (value < min) min = value;
      if (value > max) max = value;
    }
    return { count: values.length, sum, min, max, mean: sum / values.length };
  }

  /** Last gauge value recorded for `name`. */
  gaugeValue(name: string): number | undefined {
    for (let index = this.records.length - 1; index >= 0; index -= 1) {
      const record = this.records[index];
      if (record === undefined) continue;
      if (record.name === name && record.kind === 'gauge') return record.value;
    }
    return undefined;
  }

  /** Defensive copy of every record, oldest first. */
  snapshot(): MetricRecord[] {
    return this.records.map((record) => ({ ...record, attributes: { ...record.attributes } }));
  }

  reset(): void {
    this.records.length = 0;
  }

  private record(metric: MetricRecord): void {
    this.records.push(metric);
    if (this.records.length > this.capacity) this.records.shift();
    this.onRecord?.(metric);
  }
}

export function createTelemetry(options: TelemetryOptions = {}): Telemetry {
  return new Telemetry(options);
}
