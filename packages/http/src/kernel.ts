import type { ContainerContract, HttpContextContract, LoggerContract, Middleware } from '@quoravel/contracts';
import { getApplicationEnvironment, HttpException, NotFoundError } from '@quoravel/core';
import { HttpContext } from './context.js';
import { errorToResponse } from './errors.js';
import { compose } from './middleware.js';
import { json } from './response.js';
import type { Router } from './router.js';

export interface HealthOptions {
  enabled?: boolean;
  name?: string;
  version?: string;
}

export interface HttpKernelHooks {
  /** Runs at the start of every request, before global middleware. */
  onRequest?: (ctx: HttpContextContract) => void | Promise<void>;
  /** Runs when the pipeline throws (before the error response is built). */
  onError?: (error: unknown, ctx: HttpContextContract) => void;
  /** Runs after the response is produced and the scoped container disposed. */
  onTerminate?: (ctx: HttpContextContract, response: Response) => void | Promise<void>;
}

export interface HttpKernelOptions {
  router: Router;
  container: ContainerContract;
  globalMiddleware?: Middleware[];
  logger?: LoggerContract;
  env?: 'development' | 'test' | 'production';
  health?: HealthOptions;
  hooks?: HttpKernelHooks;
}

/**
 * Central HTTP request handler: builds a scoped context, runs the middleware
 * onion, dispatches the matched route and normalizes errors.
 */
export class HttpKernel {
  private readonly router: Router;
  private readonly container: ContainerContract;
  private readonly globalMiddleware: Middleware[];
  private readonly logger?: LoggerContract;
  private readonly env: 'development' | 'test' | 'production';
  private readonly health: HealthOptions;
  private readonly hooks: HttpKernelHooks | undefined;

  constructor(options: HttpKernelOptions) {
    this.router = options.router;
    this.container = options.container;
    this.globalMiddleware = options.globalMiddleware ?? [];
    this.env = options.env ?? getApplicationEnvironment();
    this.health = options.health ?? { enabled: true };
    this.hooks = options.hooks;
    if (options.logger) this.logger = options.logger;
  }

  async handle(request: Request): Promise<Response> {
    const startedAt = Date.now();
    const candidateId = request.headers.get('x-request-id');
    const incomingId = candidateId && /^[A-Za-z0-9][A-Za-z0-9._:-]{0,99}$/.test(candidateId)
      ? candidateId
      : undefined;
    const scope = this.container.createScope();
    const ctx = new HttpContext(
      request,
      scope,
      incomingId ? { requestId: incomingId } : {},
    );
    const url = new URL(request.url);
    let response: Response | undefined;

    try {
      await this.hooks?.onRequest?.(ctx);

      if (this.health.enabled !== false && url.pathname === '/_quoravel/health') {
        response = json({
          status: 'ok',
          name: this.health.name ?? 'quoravel-app',
          version: this.health.version ?? 'unknown',
        });
      } else {
        // Global middleware (static files, session, CSRF, ...) runs before routing.
        const pipeline = compose(this.globalMiddleware, (context) => this.dispatch(context, url));
        response = await pipeline(ctx);
      }

      response.headers.set('x-request-id', ctx.requestId);
      return response;
    } catch (error) {
      this.hooks?.onError?.(error, ctx);
      response = errorToResponse(error, {
        env: this.env,
        requestId: ctx.requestId,
        ...(this.logger ? { logger: this.logger } : {}),
      });
      response.headers.set('x-request-id', ctx.requestId);
      return response;
    } finally {
      try {
        // terminate(): release request-scoped resources, run hooks, then log.
        await scope.dispose?.();
      } catch (error) {
        this.logger?.error('Gagal membersihkan scoped container', {
          requestId: ctx.requestId,
          error: error instanceof Error ? error.message : String(error),
        });
      }

      if (response) {
        try {
          await this.hooks?.onTerminate?.(ctx, response);
        } catch (error) {
          // Hook terminate tidak boleh membatalkan response yang sudah jadi.
          this.logger?.error('Hook onTerminate gagal', {
            requestId: ctx.requestId,
            error: error instanceof Error ? error.message : String(error),
          });
        }
      }

      this.logger?.info(`${request.method} ${url.pathname}`, {
        requestId: ctx.requestId,
        durationMs: Date.now() - startedAt,
      });
    }
  }

  /** Matches the route and runs route middleware around the handler. */
  private async dispatch(ctx: HttpContextContract, url: URL): Promise<Response> {
    const matched = this.router.match(ctx.request.method, url.pathname);

    if (!matched) {
      throw new NotFoundError(`Rute ${ctx.request.method} ${url.pathname} tidak ditemukan.`);
    }

    if ('allowed' in matched) {
      const allow = matched.allowed.join(', ');
      if (ctx.request.method === 'OPTIONS') {
        return new Response(null, { status: 204, headers: { allow } });
      }
      const response = errorToResponse(
        new HttpException(
          405,
          'METHOD_NOT_ALLOWED',
          `Metode ${ctx.request.method} tidak diizinkan untuk ${url.pathname}.`,
        ),
        {
          env: this.env,
          requestId: ctx.requestId,
          ...(this.logger ? { logger: this.logger } : {}),
        },
      );
      response.headers.set('allow', allow);
      return response;
    }

    (ctx as HttpContext).params = matched.params;
    return compose(matched.entry.middleware, async (context) => matched.entry.handler(context))(ctx);
  }
}
