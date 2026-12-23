/**
 * @quoravel/proxy
 *
 * Proxy configuration parsing, a rotating proxy pool, and bypass rules.
 * Built on the Web `URL` API; usable in browsers, edge, and Node.
 */

export type ProxyProtocol = 'http' | 'https' | 'socks4' | 'socks5';

export interface ProxyConfig {
  protocol: ProxyProtocol;
  host: string;
  port: number;
  username?: string;
  password?: string;
}

export interface ProxyPoolOptions {
  /** Rotate sequentially when true (default); pick randomly when false. */
  rotate?: boolean;
  random?: () => number;
  /** Hosts that should never be proxied (supports `*.example.com`). */
  bypass?: readonly string[];
}

const DEFAULT_PORTS: Record<ProxyProtocol, number> = {
  http: 80,
  https: 443,
  socks4: 1080,
  socks5: 1080,
};

export function parseProxy(input: string | URL): ProxyConfig {
  const url = input instanceof URL ? input : new URL(input.includes('://') ? input : `http://${input}`);
  const protocol = url.protocol.replace(':', '') as ProxyProtocol;
  if (!(protocol in DEFAULT_PORTS)) throw new Error(`Protokol proxy tidak didukung: ${protocol}`);
  const config: ProxyConfig = {
    protocol,
    host: url.hostname,
    port: url.port ? Number(url.port) : DEFAULT_PORTS[protocol],
  };
  if (url.username) config.username = decodeURIComponent(url.username);
  if (url.password) config.password = decodeURIComponent(url.password);
  return config;
}

/** Formats a proxy back to a URL; `redact` hides the password. */
export function formatProxy(config: ProxyConfig, options: { redact?: boolean } = {}): string {
  const credentials = config.username
    ? `${encodeURIComponent(config.username)}${
        config.password === undefined ? '' : `:${options.redact ? '***' : encodeURIComponent(config.password)}`
      }@`
    : '';
  const port = config.port === DEFAULT_PORTS[config.protocol] ? '' : `:${config.port}`;
  return `${config.protocol}://${credentials}${config.host}${port}`;
}

/** `Proxy-Authorization` value for HTTP proxies; credentials are Latin-1. */
export function proxyAuthorization(config: ProxyConfig): string | undefined {
  if (!config.username) return undefined;
  return `Basic ${btoa(`${config.username}:${config.password ?? ''}`)}`;
}

export class ProxyPool {
  private readonly proxies: ProxyConfig[];
  private cursor = 0;

  constructor(proxies: readonly ProxyConfig[] = [], private readonly options: ProxyPoolOptions = {}) {
    this.proxies = [...proxies];
  }

  static from(inputs: readonly string[], options: ProxyPoolOptions = {}): ProxyPool {
    return new ProxyPool(inputs.map((input) => parseProxy(input)), options);
  }

  get size(): number {
    return this.proxies.length;
  }

  add(config: ProxyConfig): this {
    this.proxies.push(config);
    return this;
  }

  /** Next proxy for `target`, or `undefined` when bypassed or empty. */
  next(target?: string): ProxyConfig | undefined {
    if (this.proxies.length === 0) return undefined;
    if (target !== undefined && this.shouldBypass(target)) return undefined;
    if (this.options.rotate === false) {
      const random = this.options.random ?? Math.random;
      const index = Math.min(this.proxies.length - 1, Math.floor(random() * this.proxies.length));
      return this.proxies[index];
    }
    const proxy = this.proxies[this.cursor % this.proxies.length];
    this.cursor = (this.cursor + 1) % this.proxies.length;
    return proxy;
  }

  shouldBypass(target: string): boolean {
    const host = target.includes('://') ? new URL(target).hostname : target.split('/')[0] || target;
    const candidate = host.toLowerCase();
    return (this.options.bypass ?? []).some((pattern) => {
      const normalized = pattern.toLowerCase();
      if (normalized.startsWith('*.')) return candidate.endsWith(normalized.slice(1));
      return candidate === normalized;
    });
  }
}
