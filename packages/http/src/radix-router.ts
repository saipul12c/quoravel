import type { HttpMethod, Middleware, RouteHandler } from '@quoravel/contracts';

export interface RouteEntry {
  readonly method: HttpMethod;
  readonly path: string;
  readonly handler: RouteHandler;
  readonly middleware: Middleware[];
  readonly name?: string;
}

interface ParamChild {
  name: string;
  node: RadixNode;
}

interface WildcardChild {
  name: string;
  node: RadixNode;
}

interface RadixNode {
  staticChildren: Map<string, RadixNode>;
  paramChild?: ParamChild;
  wildcardChild?: WildcardChild;
  handlers: Map<HttpMethod, RouteEntry>;
}

function createNode(): RadixNode {
  return { staticChildren: new Map(), handlers: new Map() };
}

function segmentsOf(path: string): string[] {
  const normalized = path.startsWith('/') ? path : `/${path}`;
  const trimmed = normalized.length > 1 && normalized.endsWith('/') ? normalized.slice(0, -1) : normalized;
  return trimmed.split('/').filter((segment) => segment.length > 0);
}

function decodeSegment(segment: string): string {
  try {
    return decodeURIComponent(segment);
  } catch {
    return segment;
  }
}

export interface RouteMatch {
  entry: RouteEntry;
  params: Record<string, string>;
}

export interface MethodNotAllowed {
  allowed: HttpMethod[];
  params: Record<string, string>;
}

/**
 * Segment radix tree: static segments take precedence over `:param`,
 * which takes precedence over a trailing `*wildcard`.
 */
export class RadixRouter {
  private readonly root: RadixNode = createNode();

  add(entry: RouteEntry): void {
    const segments = segmentsOf(entry.path);
    let node = this.root;

    for (const segment of segments) {
      if (segment.startsWith(':')) {
        const name = segment.slice(1);
        node.paramChild ??= { name, node: createNode() };
        node = node.paramChild.node;
      } else if (segment.startsWith('*')) {
        const name = segment.slice(1) || 'wildcard';
        node.wildcardChild ??= { name, node: createNode() };
        node = node.wildcardChild.node;
      } else {
        let child = node.staticChildren.get(segment);
        if (!child) {
          child = createNode();
          node.staticChildren.set(segment, child);
        }
        node = child;
      }
    }

    node.handlers.set(entry.method, entry);
  }

  match(method: HttpMethod, pathname: string): RouteMatch | MethodNotAllowed | null {
    const candidates: Array<{ node: RadixNode; params: Record<string, string> }> = [];
    this.collect(this.root, segmentsOf(pathname), 0, {}, candidates);

    for (const candidate of candidates) {
      const entry =
        candidate.node.handlers.get(method) ??
        (method === 'HEAD' ? candidate.node.handlers.get('GET') : undefined);
      if (entry) return { entry, params: candidate.params };
    }

    const first = candidates.find((candidate) => candidate.node.handlers.size > 0);
    if (first) {
      const allowed = [...first.node.handlers.keys()];
      // HEAD selalu dilayani lewat fallback GET.
      if (allowed.includes('GET') && !allowed.includes('HEAD')) allowed.push('HEAD');
      return { allowed, params: first.params };
    }
    return null;
  }

  private collect(
    node: RadixNode,
    segments: string[],
    index: number,
    params: Record<string, string>,
    out: Array<{ node: RadixNode; params: Record<string, string> }>,
  ): void {
    if (index === segments.length) {
      out.push({ node, params });
      return;
    }

    const segment = segments[index]!;

    const staticChild = node.staticChildren.get(decodeSegment(segment));
    if (staticChild) this.collect(staticChild, segments, index + 1, params, out);

    if (node.paramChild) {
      this.collect(
        node.paramChild.node,
        segments,
        index + 1,
        { ...params, [node.paramChild.name]: decodeSegment(segment) },
        out,
      );
    }

    if (node.wildcardChild) {
      const rest = segments.slice(index).map(decodeSegment).join('/');
      out.push({
        node: node.wildcardChild.node,
        params: { ...params, [node.wildcardChild.name]: rest },
      });
    }
  }
}
