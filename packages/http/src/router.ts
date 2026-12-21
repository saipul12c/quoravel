import type { HttpMethod, Middleware, RouteHandler } from '@quoravel/contracts';
import { RadixRouter } from './radix-router.js';
import type { MethodNotAllowed, RouteMatch } from './radix-router.js';

export interface RouteOptions {
  name?: string;
  middleware?: Middleware[];
}

export interface RouteGroupOptions {
  prefix?: string;
  middleware?: Middleware[];
  name?: string;
}

export interface RouteDescriptor {
  method: HttpMethod;
  path: string;
  name?: string;
}

interface GroupState {
  prefix: string;
  middleware: Middleware[];
  name: string;
}

const METHODS: HttpMethod[] = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS', 'HEAD'];

function joinPaths(...parts: string[]): string {
  const joined = parts
    .filter((part) => part.length > 0)
    .map((part, index) => {
      let value = part;
      if (index > 0) value = value.replace(/^\/+/, '');
      if (index < parts.length - 1) value = value.replace(/\/+$/, '');
      return value;
    })
    .join('/');
  if (!joined) return '/';
  return joined.startsWith('/') ? joined : `/${joined}`;
}

/**
 * Fluent router with route groups (prefix/middleware/name) and
 * named-route URL generation.
 */
export class Router {
  private readonly table = new RadixRouter();
  private readonly named = new Map<string, { method: HttpMethod; path: string }>();
  private readonly groups: GroupState[] = [];

  get(path: string, handler: RouteHandler, options?: RouteOptions): this {
    return this.register('GET', path, handler, options);
  }
  post(path: string, handler: RouteHandler, options?: RouteOptions): this {
    return this.register('POST', path, handler, options);
  }
  put(path: string, handler: RouteHandler, options?: RouteOptions): this {
    return this.register('PUT', path, handler, options);
  }
  patch(path: string, handler: RouteHandler, options?: RouteOptions): this {
    return this.register('PATCH', path, handler, options);
  }
  delete(path: string, handler: RouteHandler, options?: RouteOptions): this {
    return this.register('DELETE', path, handler, options);
  }
  options(path: string, handler: RouteHandler, options?: RouteOptions): this {
    return this.register('OPTIONS', path, handler, options);
  }
  head(path: string, handler: RouteHandler, options?: RouteOptions): this {
    return this.register('HEAD', path, handler, options);
  }

  register(method: HttpMethod, path: string, handler: RouteHandler, options: RouteOptions = {}): this {
    const prefix = this.groups.map((group) => group.prefix).join('');
    const groupMiddleware = this.groups.flatMap((group) => group.middleware);
    const groupName = this.groups.map((group) => group.name).join('');
    const fullPath = joinPaths(prefix, path);
    const name = options.name ? `${groupName}${options.name}` : undefined;

    this.table.add({
      method,
      path: fullPath,
      handler,
      middleware: [...groupMiddleware, ...(options.middleware ?? [])],
      ...(name ? { name } : {}),
    });

    if (name) this.named.set(name, { method, path: fullPath });
    return this;
  }

  group(options: RouteGroupOptions, callback: (router: Router) => void): this {
    this.groups.push({
      prefix: options.prefix ?? '',
      middleware: options.middleware ?? [],
      name: options.name ?? '',
    });
    try {
      callback(this);
    } finally {
      this.groups.pop();
    }
    return this;
  }

  match(method: string, pathname: string): RouteMatch | MethodNotAllowed | null {
    const normalized = (METHODS.includes(method.toUpperCase() as HttpMethod)
      ? method.toUpperCase()
      : 'GET') as HttpMethod;
    return this.table.match(normalized, pathname);
  }

  /** Builds an absolute path for a named route. */
  url(name: string, params: Record<string, string | number> = {}): string {
    const route = this.named.get(name);
    if (!route) throw new Error(`Named route "${name}" tidak ditemukan.`);

    const segments = route.path.split('/').map((segment) => {
      if (segment.startsWith(':')) {
        const key = segment.slice(1);
        const value = params[key];
        if (value === undefined) throw new Error(`Parameter "${key}" wajib untuk rute "${name}".`);
        return encodeURIComponent(String(value));
      }
      if (segment.startsWith('*')) {
        const key = segment.slice(1) || 'wildcard';
        return String(params[key] ?? '');
      }
      return segment;
    });

    return segments.join('/') || '/';
  }

  has(name: string): boolean {
    return this.named.has(name);
  }

  routes(): RouteDescriptor[] {
    // The radix table does not expose its entries; named routes are the
    // common introspection need. Full listing is a post-beta feature.
    return [...this.named.entries()].map(([name, route]) => ({
      method: route.method,
      path: route.path,
      name,
    }));
  }
}
