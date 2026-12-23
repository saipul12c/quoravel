/**
 * @quoravel/tracing
 *
 * Distributed tracing primitives: trace contexts, spans and an in-memory
 * tracer. IDs follow the W3C `traceparent` shape so they can travel between
 * services through HTTP headers.
 */

export interface SpanContext {
  traceId: string;
  spanId: string;
  parentSpanId: string | undefined;
  sampled: boolean;
}

export type SpanStatus = 'unset' | 'ok' | 'error';

export interface SpanSnapshot {
  name: string;
  context: SpanContext;
  startedAt: number;
  endedAt: number | undefined;
  durationMs: number | undefined;
  status: SpanStatus;
  attributes: Record<string, unknown>;
}

export interface TracerOptions {
  /** Ratio between 0 and 1 of root spans kept. Default `1`. */
  sampleRatio?: number;
  /** Clock override, useful in tests. */
  now?: () => number;
  /** Called once for every finished span. */
  onEnd?: (span: SpanSnapshot) => void;
}

/** Random hex id of `length` characters (W3C ids are 16 or 32). */
export function randomHexId(length: number): string {
  const bytes = new Uint8Array(Math.ceil(length / 2));
  globalThis.crypto.getRandomValues(bytes);
  let hex = '';
  for (const byte of bytes) hex += byte.toString(16).padStart(2, '0');
  return hex.slice(0, length);
}

export class Span {
  readonly name: string;
  readonly context: SpanContext;
  readonly startedAt: number;
  private readonly attributes: Record<string, unknown> = {};
  private readonly now: () => number;
  private readonly onEnd: ((span: SpanSnapshot) => void) | undefined;
  private endedAt: number | undefined;
  private status: SpanStatus = 'unset';

  constructor(
    name: string,
    context: SpanContext,
    options: { now?: () => number; onEnd?: (span: SpanSnapshot) => void } = {},
  ) {
    this.name = name;
    this.context = context;
    this.now = options.now ?? (() => Date.now());
    this.onEnd = options.onEnd;
    this.startedAt = this.now();
  }

  setAttribute(key: string, value: unknown): this {
    this.attributes[key] = value;
    return this;
  }

  setStatus(status: SpanStatus): this {
    this.status = status;
    return this;
  }

  /** Ends the span once; later calls return the same snapshot. */
  end(): SpanSnapshot {
    if (this.endedAt === undefined) {
      this.endedAt = this.now();
      this.onEnd?.(this.snapshot());
    }
    return this.snapshot();
  }

  private snapshot(): SpanSnapshot {
    return {
      name: this.name,
      context: this.context,
      startedAt: this.startedAt,
      endedAt: this.endedAt,
      durationMs: this.endedAt === undefined ? undefined : this.endedAt - this.startedAt,
      status: this.status,
      attributes: { ...this.attributes },
    };
  }
}

export class Tracer {
  private readonly sampleRatio: number;
  private readonly now: () => number;
  private readonly onEnd: ((span: SpanSnapshot) => void) | undefined;
  private readonly finished: SpanSnapshot[] = [];

  constructor(options: TracerOptions = {}) {
    this.sampleRatio = Math.min(Math.max(options.sampleRatio ?? 1, 0), 1);
    this.now = options.now ?? (() => Date.now());
    this.onEnd = options.onEnd;
  }

  /** Starts a span; pass the parent context to keep the trace connected. */
  startSpan(name: string, parent?: SpanContext): Span {
    const context: SpanContext = {
      traceId: parent?.traceId ?? randomHexId(32),
      spanId: randomHexId(16),
      parentSpanId: parent?.spanId,
      sampled: parent?.sampled ?? Math.random() < this.sampleRatio,
    };
    return new Span(name, context, {
      now: this.now,
      onEnd: (span) => {
        this.finished.push(span);
        this.onEnd?.(span);
      },
    });
  }

  /** Finished spans, oldest first. */
  spans(): SpanSnapshot[] {
    return [...this.finished];
  }
}

/** Serialises a context as a W3C `traceparent` header value. */
export function formatTraceparent(context: SpanContext): string {
  return `00-${context.traceId}-${context.spanId}-${context.sampled ? '01' : '00'}`;
}

/** Parses a W3C `traceparent` header; returns `undefined` when malformed. */
export function parseTraceparent(header: string): SpanContext | undefined {
  const parts = header.trim().split('-');
  if (parts.length !== 4) return undefined;
  const version = parts[0];
  const traceId = parts[1];
  const spanId = parts[2];
  const flags = parts[3];
  if (version !== '00' || flags === undefined) return undefined;
  if (traceId === undefined || traceId.length !== 32) return undefined;
  if (spanId === undefined || spanId.length !== 16) return undefined;
  return { traceId, spanId, parentSpanId: undefined, sampled: (Number.parseInt(flags, 16) & 1) === 1 };
}

export function createTracer(options: TracerOptions = {}): Tracer {
  return new Tracer(options);
}
