import type { HttpContextContract, LoggerContract } from '@quoravel/contracts';
import { getApplicationEnvironment, HttpException } from '@quoravel/core';
import { compose, json } from '@quoravel/http';
import type { ActionManifest } from './manifest.js';

export interface RpcServerOptions {
  manifest: ActionManifest;
  env?: 'development' | 'test' | 'production';
  logger?: LoggerContract;
  onError?: (error: unknown, ctx: HttpContextContract) => void;
}

const RPC_PATTERN = /^\/_quoravel\/rpc\/([0-9a-f]{6,64})\/?$/;

/**
 * Creates the `/_quoravel/rpc/:hash` handler. CSRF/authentication middleware
 * run in the global HTTP pipeline before this handler; actions may declare
 * their own middleware for extra authorization.
 */
export function createRpcHandler(
  options: RpcServerOptions,
): (ctx: HttpContextContract) => Promise<Response> {
  const environment = options.env ?? getApplicationEnvironment();
  return async (ctx: HttpContextContract): Promise<Response> => {
    const requestId = ctx.requestId;

    const fail = (
      status: number,
      code: string,
      message: string,
      fields?: Record<string, string[]>,
    ): Response =>
      json(
        {
          ok: false,
          error: {
            code,
            message,
            ...(fields ? { fields } : {}),
            requestId,
          },
        },
        { status },
      );

    if (ctx.request.method !== 'POST') {
      return fail(405, 'METHOD_NOT_ALLOWED', 'Gunakan metode POST untuk RPC.');
    }

    const match = RPC_PATTERN.exec(new URL(ctx.request.url).pathname);
    if (!match) return fail(404, 'NOT_FOUND', 'Endpoint RPC tidak ditemukan.');

    const action = options.manifest.byHash.get(match[1]!);
    if (!action) return fail(404, 'NOT_FOUND', 'Action tidak ditemukan.');

    try {
      const rawInput = await ctx.input();
      let input: unknown = rawInput;

      if (action.input) {
        const parsed = action.input.parse(rawInput);
        if (!parsed.ok) {
          return fail(422, 'VALIDATION_ERROR', 'Input tidak valid.', parsed.fields);
        }
        input = parsed.value;
      }

      const runner = async (context: HttpContextContract): Promise<Response> => {
        const result = await action.handler(input as never, context);
        if (result instanceof Response) return result;

        if (action.output) {
          const output = action.output.parse(result);
          if (!output.ok) {
            return fail(500, 'INTERNAL_ERROR', 'Output action tidak valid.', output.fields);
          }
          return json({ ok: true, data: output.value });
        }

        return json({ ok: true, data: result });
      };

      return await compose(action.middleware, runner)(ctx);
    } catch (error) {
      options.onError?.(error, ctx);

      if (error instanceof HttpException) {
        return fail(error.status, error.code, error.message, error.fields);
      }

      options.logger?.error('RPC action error', {
        requestId,
        stack: error instanceof Error ? error.stack : String(error),
      });

      const message =
        environment === 'production'
          ? 'Terjadi kesalahan internal.'
          : error instanceof Error
            ? error.message
            : String(error);
      return fail(500, 'INTERNAL_ERROR', message);
    }
  };
}
