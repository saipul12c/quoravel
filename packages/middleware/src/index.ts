import type { HttpContextContract, Middleware } from '@quoravel/contracts';

/**
 * @quoravel/middleware
 *
 * Composition utilities for the onion-model middleware pipeline:
 * `compose()`, conditional wrappers (`when`, `only`, `except`) and a named
 * registry for reusable groups.
 */

export type { Middleware } from '@quoravel/contracts';

/** Composes middleware into a single onion-model function. */
export function compose(...layers: Middleware[]): Middleware {
  return (ctx, next) => {
    let index = -1;

    const dispatch = (position: number): Promise<Response> => {
      if (position <= index) {
        return Promise.reject(
          new Error('next() dipanggil lebih dari sekali dalam satu middleware.'),
        );
      }
      index = position;
      const layer = layers[position];
      if (!layer) return next();
      return layer(ctx, () => dispatch(position + 1));
    };

    return dispatch(0);
  };
}

/** Identity helper that keeps middleware types inferred. */
export function defineMiddleware(middleware: Middleware): Middleware {
  return middleware;
}

/** Runs `middleware` only when `condition` is truthy. */
export function when(
  condition: boolean | ((ctx: HttpContextContract) => boolean),
  middleware: Middleware,
): Middleware {
  return (ctx, next) =>
    (typeof condition === 'function' ? condition(ctx) : condition) ? middleware(ctx, next) : next();
}

function pathnameOf(ctx: HttpContextContract): string {
  try {
    return new URL(ctx.request.url).pathname;
  } catch {
    return ctx.request.url;
  }
}

/** Runs `middleware` only when the request path starts with one of `paths`. */
export function only(paths: readonly string[], middleware: Middleware): Middleware {
  return (ctx, next) =>
    paths.some((path) => pathnameOf(ctx).startsWith(path)) ? middleware(ctx, next) : next();
}

/** Runs `middleware` unless the request path starts with one of `paths`. */
export function except(paths: readonly string[], middleware: Middleware): Middleware {
  return (ctx, next) =>
    paths.some((path) => pathnameOf(ctx).startsWith(path)) ? next() : middleware(ctx, next);
}

/** Named middleware groups resolved at route definition time. */
export class MiddlewareRegistry {
  private readonly groups = new Map<string, Middleware[]>();

  register(name: string, ...middleware: Middleware[]): this {
    const group = this.groups.get(name) ?? [];
    group.push(...middleware);
    this.groups.set(name, group);
    return this;
  }

  has(name: string): boolean {
    return this.groups.has(name);
  }

  get(name: string): Middleware[] {
    return [...(this.groups.get(name) ?? [])];
  }

  /** Expands group names into a flat middleware list. */
  resolve(names: readonly string[]): Middleware[] {
    return names.flatMap((name) => this.get(name));
  }

  clear(): void {
    this.groups.clear();
  }
}
