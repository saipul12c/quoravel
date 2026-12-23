import { signal } from '@quoravel/ui';
import type { ReadonlySignal } from '@quoravel/ui';

/**
 * @quoravel/router-client
 *
 * Frontend router driven by a signal: pattern matching (`/posts/:id`),
 * navigation guards (return `false` to cancel or a string to redirect) and a
 * pluggable history (browser or in-memory for tests/SSR).
 */

export interface RouteDefinition {
  path: string;
  name?: string;
  meta?: Record<string, unknown>;
}

export interface RouteLocation {
  path: string;
  name?: string;
  params: Record<string, string>;
  query: Record<string, string>;
}

export interface RouterHistory {
  location(): string;
  push(path: string): void;
  replace(path: string): void;
  listen?(callback: (path: string) => void): () => void;
}

export interface RouterOptions {
  initial?: string;
  history?: RouterHistory;
}

export interface NavigateOptions {
  replace?: boolean;
}

export type NavigationGuard = (
  to: RouteLocation,
  from: RouteLocation | null,
) => boolean | string | void | Promise<boolean | string | void>;

const MAX_REDIRECTS = 10;

export function parseLocation(path: string): {
  pathname: string;
  query: Record<string, string>;
} {
  const [rawPath = '/', rawQuery = ''] = path.split('?');
  const query: Record<string, string> = {};
  new URLSearchParams(rawQuery).forEach((value, key) => {
    query[key] = value;
  });
  return { pathname: rawPath || '/', query };
}

/** Matches `/posts/:id` against `/posts/42`; `*` consumes the rest. */
export function matchPath(pattern: string, pathname: string): Record<string, string> | null {
  const patternParts = pattern.split('/').filter(Boolean);
  const pathParts = pathname.split('/').filter(Boolean);
  const params: Record<string, string> = {};

  let index = 0;
  for (; index < patternParts.length; index++) {
    const part = patternParts[index]!;
    if (part === '*') return params;

    const value = pathParts[index];
    if (value === undefined) return null;

    if (part.startsWith(':')) {
      try {
        params[part.slice(1)] = decodeURIComponent(value);
      } catch {
        params[part.slice(1)] = value;
      }
      continue;
    }

    if (part !== value) return null;
  }

  return index === pathParts.length ? params : null;
}

export class ClientRouter {
  private readonly routes: RouteDefinition[];
  private readonly history: RouterHistory;
  private readonly current = signal<RouteLocation | null>(null);
  private readonly guards: NavigationGuard[] = [];
  private stopListening: (() => void) | null = null;

  constructor(routes: RouteDefinition[], options: RouterOptions = {}) {
    this.routes = [...routes];
    this.history = options.history ?? createBrowserHistory();
    if (options.initial !== undefined) {
      this.current.value = this.resolve(options.initial);
    }
  }

  get location(): ReadonlySignal<RouteLocation | null> {
    return this.current;
  }

  get path(): string {
    return this.current.value?.path ?? '/';
  }

  resolve(path: string): RouteLocation {
    const { pathname, query } = parseLocation(path);

    for (const route of this.routes) {
      const params = matchPath(route.path, pathname);
      if (params) {
        return {
          path: pathname,
          params,
          query,
          ...(route.name !== undefined ? { name: route.name } : {}),
        };
      }
    }

    return { path: pathname, params: {}, query };
  }

  addGuard(guard: NavigationGuard): () => void {
    this.guards.push(guard);
    return () => {
      const index = this.guards.indexOf(guard);
      if (index >= 0) this.guards.splice(index, 1);
    };
  }

  navigate(path: string, options: NavigateOptions = {}): Promise<boolean> {
    return this.navigateInternal(path, options, 0);
  }

  private async navigateInternal(
    path: string,
    options: NavigateOptions,
    depth: number,
  ): Promise<boolean> {
    if (depth > MAX_REDIRECTS) {
      throw new Error('Terlalu banyak redirect navigasi (kemungkinan loop guard).');
    }

    const to = this.resolve(path);
    const from = this.current.value;

    for (const guard of this.guards) {
      const outcome = await guard(to, from);
      if (outcome === false) return false;
      if (typeof outcome === 'string' && outcome !== path) {
        return this.navigateInternal(outcome, { replace: true }, depth + 1);
      }
    }

    if (options.replace) this.history.replace(path);
    else this.history.push(path);
    this.current.value = to;
    return true;
  }

  /** Starts listening to history changes; returns a stop function. */
  start(initial?: string): () => void {
    void this.navigate(initial ?? this.history.location(), { replace: true });
    this.stopListening =
      this.history.listen?.((next) => {
        void this.navigate(next, { replace: true });
      }) ?? null;
    return () => this.destroy();
  }

  destroy(): void {
    this.stopListening?.();
    this.stopListening = null;
  }
}

export function createBrowserHistory(): RouterHistory {
  if (typeof window === 'undefined') return createMemoryHistory();

  return {
    location: () => `${window.location.pathname}${window.location.search}`,
    push: (path) => window.history.pushState(null, '', path),
    replace: (path) => window.history.replaceState(null, '', path),
    listen: (callback) => {
      const onPopState = (): void =>
        callback(`${window.location.pathname}${window.location.search}`);
      window.addEventListener('popstate', onPopState);
      return () => window.removeEventListener('popstate', onPopState);
    },
  };
}

/** History without side effects, for tests and server rendering. */
export function createMemoryHistory(initial = '/'): RouterHistory {
  let current = initial;
  return {
    location: () => current,
    push: (path) => {
      current = path;
    },
    replace: (path) => {
      current = path;
    },
  };
}

export function createRouter(
  routes: RouteDefinition[],
  options: RouterOptions = {},
): ClientRouter {
  return new ClientRouter(routes, options);
}
