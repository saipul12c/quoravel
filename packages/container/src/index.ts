import type { Constructor, ContainerContract, Factory, Token } from '@quoravel/contracts';
import { Container } from '@quoravel/core';

/**
 * @quoravel/container
 *
 * Dependency-injection ergonomics on top of the IoC container from
 * `@quoravel/core`: typed tokens, `injectable()` metadata, conditional
 * bindings, bulk resolution and lazy proxies.
 */

export { Container, CircularDependencyError, BindingNotFoundError } from '@quoravel/core';
export type { BindingScope, ContainerContract, Factory, Token } from '@quoravel/contracts';

/** Creates a namespaced symbol token shared across module instances. */
export function createToken<T = unknown>(description: string): Token<T> {
  return Symbol.for(`quoravel.${description}`) as Token<T>;
}

export function createContainer(): Container {
  return new Container();
}

/**
 * Records constructor dependencies as `inject` metadata so the container can
 * auto-resolve the class without relying on parameter names.
 *
 * ```ts
 * @injectable(TOKEN.Database, Logger)
 * class UserRepository {}
 * ```
 */
export function injectable(
  ...dependencies: Token[]
): <T extends Constructor<unknown>>(target: T) => T {
  return (target) => {
    Object.defineProperty(target, 'inject', { value: dependencies, configurable: true });
    return target;
  };
}

/** Binds `token` only when no binding exists yet. */
export function bindIf<T>(
  container: ContainerContract,
  token: Token<T>,
  factory: Factory<T>,
): ContainerContract {
  if (!container.has(token)) container.bind(token, factory);
  return container;
}

/** Resolves several tokens at once, preserving order. */
export function resolveAll(container: ContainerContract, tokens: readonly Token[]): unknown[] {
  return tokens.map((token) => container.resolve(token));
}

/** Resolves a token on first access and caches the instance afterwards. */
export function lazy<T>(container: ContainerContract, token: Token<T>): () => T {
  let value: T | undefined;
  let resolved = false;
  return () => {
    if (!resolved) {
      value = container.resolve(token);
      resolved = true;
    }
    return value as T;
  };
}
