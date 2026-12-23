import type { BindingScope, ContainerContract, Factory, Token } from '@quoravel/contracts';

interface Binding<T> {
  scope: BindingScope;
  factory: Factory<T>;
}

interface InjectableConstructor {
  inject?: Token[];
  toString(): string;
}

function tokenName(token: Token): string {
  if (typeof token === 'string') return token;
  if (typeof token === 'symbol') return token.description ?? token.toString();
  return token.name || 'anonymous';
}

export class CircularDependencyError extends Error {
  constructor(readonly chain: Token[]) {
    super(`Circular dependency detected: ${chain.map(tokenName).join(' -> ')}`);
    this.name = 'CircularDependencyError';
  }
}

export class ScopeLeakError extends Error {
  constructor(
    readonly singletonToken: Token,
    readonly scopedToken: Token,
  ) {
    super(`Singleton binding "${tokenName(singletonToken)}" cannot depend on scoped binding "${tokenName(scopedToken)}".`);
    this.name = 'ScopeLeakError';
  }
}

export class BindingNotFoundError extends Error {
  constructor(
    readonly token: Token,
    readonly chain: Token[] = [],
  ) {
    const suffix = chain.length > 0 ? ` (while resolving: ${chain.map(tokenName).join(' -> ')})` : '';
    super(`No binding registered for token "${tokenName(token)}"${suffix}.`);
    this.name = 'BindingNotFoundError';
  }
}

/**
 * IoC container with `transient`, `singleton` and `scoped` lifecycles,
 * recursive resolution and circular dependency detection.
 */
export class Container implements ContainerContract {
  private readonly bindings = new Map<Token, Binding<unknown>>();
  private readonly singletons = new Map<Token, unknown>();
  private readonly scopedInstances = new Map<Token, unknown>();
  private parent: Container | null = null;
  private readonly resolving: Token[] = [];
  private readonly singletonResolutionStack: Token[] = [];
  private readonly disposers: Array<() => void | Promise<void>> = [];

  bind<T>(token: Token<T>, factory: Factory<T>): this {
    return this.register(token, factory, 'transient');
  }

  singleton<T>(token: Token<T>, factory: Factory<T>): this {
    return this.register(token, factory, 'singleton');
  }

  scoped<T>(token: Token<T>, factory: Factory<T>): this {
    return this.register(token, factory, 'scoped');
  }

  instance<T>(token: Token<T>, value: T): this {
    this.register(token, () => value, 'singleton');
    this.singletons.set(token, value);
    return this;
  }

  has(token: Token): boolean {
    return this.lookup(token) !== undefined;
  }

  /** Creates a request-scoped container sharing bindings and singletons. */
  createScope(): Container {
    const scope = new Container();
    scope.parent = this;
    return scope;
  }

  resolve<T>(token: Token<T>): T {
    return this.resolveToken(token as Token) as T;
  }

  /** Removes a cached singleton/scoped instance (the binding stays). */
  forgetInstance(token: Token): this {
    this.singletonStore().delete(token);
    this.scopedInstances.delete(token);
    return this;
  }

  /** Registers a callback that runs when this container (scope) is disposed. */
  onDispose(fn: () => void | Promise<void>): this {
    this.disposers.push(fn);
    return this;
  }

  /** Runs disposal callbacks in reverse order and clears scoped instances. */
  async dispose(): Promise<void> {
    for (const fn of this.disposers.splice(0).reverse()) {
      try {
        await fn();
      } catch (error) {
        console.error('[quoravel/core] dispose error:', error);
      }
    }
    this.scopedInstances.clear();
  }

  private register<T>(token: Token<T>, factory: Factory<T>, scope: BindingScope): this {
    this.bindings.set(token, { scope, factory: factory as Factory<unknown> });
    return this;
  }

  private lookup(token: Token): Binding<unknown> | undefined {
    return this.bindings.get(token) ?? this.parent?.lookup(token);
  }

  /** Root container owns singleton instances. */
  private singletonStore(): Map<Token, unknown> {
    return this.parent ? this.parent.singletonStore() : this.singletons;
  }

  private resolveToken(token: Token): unknown {
    if (this.resolving.includes(token)) {
      throw new CircularDependencyError([...this.resolving, token]);
    }

    const binding = this.lookup(token);

    if (!binding) {
      // Auto-resolve plain classes even when they were not registered.
      if (typeof token === 'function') {
        return this.resolveWithStack(token, () => this.buildClass(token as new (...args: unknown[]) => unknown));
      }
      throw new BindingNotFoundError(token, [...this.resolving]);
    }

    if (binding.scope === 'singleton') {
      const store = this.singletonStore();
      if (store.has(token)) return store.get(token);
      return this.resolveWithStack(token, () => {
        this.singletonResolutionStack.push(token);
        try {
          const value = binding.factory(this);
          store.set(token, value);
          return value;
        } finally {
          this.singletonResolutionStack.pop();
        }
      });
    }

    if (binding.scope === 'scoped') {
      const singletonToken = this.singletonResolutionStack[this.singletonResolutionStack.length - 1];
      if (singletonToken !== undefined) {
        throw new ScopeLeakError(singletonToken, token);
      }
      if (this.scopedInstances.has(token)) return this.scopedInstances.get(token);
      return this.resolveWithStack(token, () => {
        const value = binding.factory(this);
        this.scopedInstances.set(token, value);
        return value;
      });
    }

    return this.resolveWithStack(token, () => binding.factory(this));
  }

  private resolveWithStack(token: Token, build: () => unknown): unknown {
    this.resolving.push(token);
    try {
      return build();
    } finally {
      this.resolving.pop();
    }
  }

  private buildClass(ctor: new (...args: unknown[]) => unknown): unknown {
    const deps = this.dependenciesOf(ctor);
    const args = deps.map((dep) => this.resolveToken(dep));
    return new ctor(...args);
  }

  /**
   * Dependencies come from a static `inject` array when present, otherwise
   * from constructor parameter names (which are kept in ESM output and must be
   * registered as tokens).
   */
  private dependenciesOf(ctor: InjectableConstructor): Token[] {
    const inject = ctor.inject;
    if (Array.isArray(inject)) return inject;

    const source = ctor.toString();
    const match = /constructor\s*\(([\s\S]*?)\)\s*\{/.exec(source);
    if (!match?.[1]) return [];

    return match[1]
      .split(',')
      .map((param) => param.trim())
      .filter((param) => param.length > 0 && !param.startsWith('...'))
      .map((param) => param.split(/[=:]/)[0]?.trim() ?? '')
      .filter((name) => name.length > 0);
  }
}
