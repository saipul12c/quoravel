/**
 * @quoravel/context
 *
 * Application and request contexts. A context is a keyed value store
 * that inherits from a parent context; request contexts add HTTP
 * metadata and can be tracked with a stack.
 */

export interface ContextOptions {
  readonly id?: string;
}

let contextSequence = 0;

function nextContextId(): string {
  contextSequence += 1;
  return `ctx-${Date.now().toString(36)}-${contextSequence.toString(36)}`;
}

export class Context {
  readonly id: string;
  private readonly values = new Map<string, unknown>();
  private readonly parent: Context | undefined;

  constructor(options: ContextOptions = {}, parent?: Context) {
    this.id = options.id ?? nextContextId();
    this.parent = parent;
  }

  set<T>(key: string, value: T): this {
    if (!key.trim()) throw new Error('Kunci context tidak boleh kosong.');
    this.values.set(key, value);
    return this;
  }

  /** Reads from this context, falling back to its parent chain. */
  get<T = unknown>(key: string): T | undefined {
    if (this.values.has(key)) return this.values.get(key) as T;
    return this.parent?.get<T>(key);
  }

  has(key: string): boolean {
    return this.values.has(key) || (this.parent?.has(key) ?? false);
  }

  require<T = unknown>(key: string): T {
    const value = this.get<T>(key);
    if (value === undefined) throw new Error(`Nilai context "${key}" tidak ditemukan.`);
    return value;
  }

  /** Removes a value from this context only, never from the parent. */
  delete(key: string): boolean {
    return this.values.delete(key);
  }

  keys(): string[] {
    return [...new Set([...(this.parent?.keys() ?? []), ...this.values.keys()])];
  }

  /** Flattened snapshot: parent values first, then local values. */
  toObject(): Record<string, unknown> {
    const result: Record<string, unknown> = this.parent ? this.parent.toObject() : {};
    for (const [key, value] of this.values) result[key] = value;
    return result;
  }
}

export interface RequestMeta {
  readonly method: string;
  readonly path: string;
  readonly id?: string;
}

export class RequestContext extends Context {
  readonly request: RequestMeta;
  readonly startedAt: number;

  constructor(request: RequestMeta, parent?: Context, options: ContextOptions = {}) {
    super({ id: options.id ?? request.id ?? nextContextId() }, parent);
    this.request = request;
    this.startedAt = Date.now();
  }

  get elapsed(): number {
    return Date.now() - this.startedAt;
  }
}

export class ApplicationContext extends Context {
  readonly name: string;

  constructor(name: string, options: ContextOptions = {}) {
    super(options);
    if (!name.trim()) throw new Error('Nama aplikasi tidak boleh kosong.');
    this.name = name;
  }

  request(info: RequestMeta, options: ContextOptions = {}): RequestContext {
    return new RequestContext(info, this, options);
  }
}

export class RequestContextStack {
  private readonly stack: RequestContext[] = [];

  /** Pushes a request context and returns an idempotent dispose function. */
  push(context: RequestContext): () => void {
    this.stack.push(context);
    let disposed = false;
    return () => {
      if (disposed) return;
      disposed = true;
      const index = this.stack.lastIndexOf(context);
      if (index >= 0) this.stack.splice(index, 1);
    };
  }

  get current(): RequestContext | undefined {
    return this.stack[this.stack.length - 1];
  }

  get depth(): number {
    return this.stack.length;
  }
}

export function createApplicationContext(name: string, options: ContextOptions = {}): ApplicationContext {
  return new ApplicationContext(name, options);
}
