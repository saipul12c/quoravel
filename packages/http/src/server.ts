import { createServer as createHttpServer } from 'node:http';
import type { IncomingMessage, Server, ServerResponse } from 'node:http';
import { Readable } from 'node:stream';
import type { HttpKernel } from './kernel.js';
import { REMOTE_ADDRESS } from './request.js';

/** Converts a Node incoming message into a Web standard Request. */
export function toWebRequest(req: IncomingMessage): Request {
  const encrypted = Boolean((req.socket as { encrypted?: boolean }).encrypted);
  const protocol = encrypted ? 'https' : 'http';
  const host = req.headers.host ?? 'localhost';
  const url = new URL(req.url ?? '/', `${protocol}://${host}`);

  const headers = new Headers();
  for (const [key, value] of Object.entries(req.headers)) {
    if (Array.isArray(value)) {
      for (const item of value) headers.append(key, item);
    } else if (value !== undefined) {
      headers.set(key, value);
    }
  }

  const method = (req.method ?? 'GET').toUpperCase();
  const init: RequestInit & { duplex?: 'half' } = { method, headers };
  if (method !== 'GET' && method !== 'HEAD') {
    init.body = Readable.toWeb(req) as unknown as ReadableStream;
    init.duplex = 'half';
  }

  const request = new Request(url, init);
  Object.defineProperty(request, REMOTE_ADDRESS, {
    value: req.socket.remoteAddress ?? '',
    enumerable: false,
  });
  return request;
}

/** Streams a Web Response back through a Node server response. */
export async function sendWebResponse(res: ServerResponse, response: Response): Promise<void> {
  res.statusCode = response.status;
  if (response.statusText) res.statusMessage = response.statusText;

  for (const [key, value] of response.headers) {
    if (key.toLowerCase() === 'set-cookie') continue;
    res.setHeader(key, value);
  }

  const cookies =
    typeof response.headers.getSetCookie === 'function' ? response.headers.getSetCookie() : [];
  if (cookies.length > 0) res.setHeader('set-cookie', cookies);

  if (!response.body) {
    res.end();
    return;
  }

  const reader = response.body.getReader();
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      res.write(value);
    }
  } finally {
    res.end();
  }
}

export interface ServeOptions {
  port?: number;
  hostname?: string;
  onListening?: (address: string) => void;
}

export interface RunningServer {
  server: Server;
  close: () => Promise<void>;
}

/** Starts a Node HTTP server backed by a Quoravel kernel. */
export function serve(kernel: HttpKernel, options: ServeOptions = {}): RunningServer {
  const server = createHttpServer((req, res) => {
    void (async () => {
      try {
        const response = await kernel.handle(toWebRequest(req));
        await sendWebResponse(res, response);
      } catch {
        if (!res.headersSent) {
          res.statusCode = 500;
          res.setHeader('content-type', 'application/json; charset=utf-8');
        }
        res.end(JSON.stringify({ error: { code: 'INTERNAL_ERROR', message: 'Terjadi kesalahan internal.' } }));
      }
    })();
  });

  const hostname = options.hostname ?? '0.0.0.0';
  const port = options.port ?? 3000;
  server.listen(port, hostname, () => {
    options.onListening?.(`http://localhost:${port}`);
  });

  return {
    server,
    close: () =>
      new Promise<void>((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()));
      }),
  };
}

export interface ShutdownOptions {
  timeoutMs?: number;
  onShutdown?: () => Promise<void> | void;
  /** Injectable for tests; defaults to the real process. */
  signals?: Pick<NodeJS.Process, 'on' | 'off'>;
  /** Injectable for tests; defaults to process.exit. */
  exit?: (code: number) => void;
}

export interface ShutdownController {
  /** Runs the shutdown sequence once (also bound to SIGTERM/SIGINT). */
  shutdown: () => Promise<void>;
  /** Removes the signal listeners. */
  dispose: () => void;
}

/**
 * Handles SIGTERM/SIGINT: stop accepting connections, let in-flight requests
 * finish within `timeoutMs`, run cleanup, then exit with the appropriate code.
 * Concurrent calls share one promise so callers can reliably await shutdown.
 */
export function installGracefulShutdown(
  server: Server,
  options: ShutdownOptions = {},
): ShutdownController {
  const timeoutMs = options.timeoutMs ?? 10_000;
  const signals = options.signals ?? process;
  const exit = options.exit ?? ((code: number) => process.exit(code));
  let shutdownPromise: Promise<void> | undefined;

  const shutdown = (): Promise<void> => {
    if (shutdownPromise) return shutdownPromise;

    shutdownPromise = (async () => {
      let timedOut = false;
      const force = setTimeout(() => {
        timedOut = true;
        server.closeAllConnections?.();
      }, timeoutMs);
      force.unref();

      server.closeIdleConnections?.();
      await new Promise<void>((resolvePromise) => {
        if (!server.listening) {
          resolvePromise();
          return;
        }
        server.close(() => resolvePromise());
      });
      clearTimeout(force);

      try {
        await options.onShutdown?.();
      } catch {
        exit(1);
        return;
      }

      exit(timedOut ? 1 : 0);
    })();

    return shutdownPromise;
  };

  const onSigterm = (): void => void shutdown();
  const onSigint = (): void => void shutdown();
  signals.on('SIGTERM', onSigterm);
  signals.on('SIGINT', onSigint);

  return {
    shutdown,
    dispose: () => {
      signals.off('SIGTERM', onSigterm);
      signals.off('SIGINT', onSigint);
    },
  };
}
