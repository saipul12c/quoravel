import { describe, expect, it } from 'vitest';
import { BindingNotFoundError, CircularDependencyError, Container, ScopeLeakError } from './container.js';

describe('Container', () => {
  it('resolves transient bindings to new instances', () => {
    const container = new Container();
    container.bind('service', () => ({ id: Math.random() }));
    expect(container.resolve('service')).not.toBe(container.resolve('service'));
  });

  it('caches singleton instances', () => {
    const container = new Container();
    container.singleton('config', () => ({ value: 1 }));
    expect(container.resolve('config')).toBe(container.resolve('config'));
  });

  it('caches scoped instances per scope only', () => {
    const container = new Container();
    container.scoped('request', () => ({}));
    const scope = container.createScope();

    expect(scope.resolve('request')).toBe(scope.resolve('request'));
    expect(scope.resolve('request')).not.toBe(container.resolve('request'));
  });

  it('shares singletons and bindings with child scopes', () => {
    const container = new Container();
    container.singleton('db', () => ({ name: 'db' }));
    const scope = container.createScope();
    expect(scope.resolve('db')).toBe(container.resolve('db'));
    expect(scope.has('db')).toBe(true);
  });

  it('registers instances directly', () => {
    const container = new Container();
    const value = { hello: 'world' };
    container.instance('value', value);
    expect(container.resolve('value')).toBe(value);
  });

  it('auto-resolves classes using static inject', () => {
    class Dependency {
      readonly name = 'dep';
    }
    class Service {
      static inject = [Dependency];
      constructor(readonly dependency: Dependency) {}
    }

    const service = new Container().resolve(Service);
    expect(service).toBeInstanceOf(Service);
    expect(service.dependency).toBeInstanceOf(Dependency);
  });

  it('auto-resolves classes using constructor parameter names', () => {
    class Dependency {}
    class LegacyService {
      constructor(readonly dependency: Dependency) {}
    }

    const container = new Container();
    container.bind('dependency', () => new Dependency());
    const service = container.resolve(LegacyService);
    expect(service.dependency).toBeInstanceOf(Dependency);
  });

  it('detects circular dependencies with a clear chain', () => {
    const container = new Container();
    container.bind('a', (c) => c.resolve('b'));
    container.bind('b', (c) => c.resolve('a'));

    expect(() => container.resolve('a')).toThrow(CircularDependencyError);
    expect(() => container.resolve('a')).toThrow(/a -> b -> a/);
  });

  it('throws a helpful error for missing bindings', () => {
    expect(() => new Container().resolve('missing')).toThrow(BindingNotFoundError);
    expect(() => new Container().resolve('missing')).toThrow(/"missing"/);
  });


  it('rejects singleton bindings that capture scoped dependencies', () => {
    const container = new Container();
    container.scoped('request', () => ({ id: 'request' }));
    container.singleton('service', (scope) => ({
      request: scope.resolve('request'),
    }));

    expect(() => container.resolve('service')).toThrow(ScopeLeakError);
    expect(() => container.resolve('service')).toThrow(/service.*request/);
  });

  it('rejects scoped dependencies hidden behind transient bindings', () => {
    const container = new Container();
    container.scoped('request', () => ({ id: 'request' }));
    container.bind('transient-service', (scope) => ({
      request: scope.resolve('request'),
    }));
    container.singleton('singleton-service', (scope) =>
      scope.resolve('transient-service'),
    );

    expect(() => container.resolve('singleton-service')).toThrow(ScopeLeakError);
  });

  it('allows scoped bindings to depend on singletons', () => {
    const container = new Container();
    container.singleton('config', () => ({ appName: 'Quoravel' }));
    container.scoped('request', (scope) => ({
      config: scope.resolve('config'),
    }));
    const firstScope = container.createScope();
    const secondScope = container.createScope();

    expect(firstScope.resolve<{ config: { appName: string } }>('request').config).toBe(container.resolve('config'));
    expect(secondScope.resolve<{ config: { appName: string } }>('request').config).toBe(container.resolve('config'));
  });

  it('forgets cached instances while keeping the binding', () => {
    const container = new Container();
    container.singleton('value', () => ({ n: Math.random() }));
    const first = container.resolve('value');
    container.forgetInstance('value');
    expect(container.resolve('value')).not.toBe(first);
  });

  it('registers cleanup callbacks that run on scope disposal', async () => {
    const container = new Container();
    const disposed: string[] = [];
    const scope = container.createScope();
    scope.onDispose(() => {
      disposed.push('first');
    });
    scope.onDispose(() => {
      disposed.push('second');
    });

    await scope.dispose();
    expect(disposed).toEqual(['second', 'first']);
  });
});
