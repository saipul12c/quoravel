import type { ErrorEnvelope, LoggerContract } from '@quoravel/contracts';
import { getApplicationEnvironment, HttpException } from '@quoravel/core';
import { json } from './response.js';

export interface ErrorResponseOptions {
  env?: 'development' | 'test' | 'production';
  requestId?: string;
  logger?: LoggerContract;
}

/**
 * Normalizes any thrown value into the uniform HTTP error envelope
 * (ARCHITECTURE §7.2). Stack traces are only exposed outside production.
 */
export function errorToResponse(error: unknown, options: ErrorResponseOptions = {}): Response {
  const requestId = options.requestId;
  const production = (options.env ?? getApplicationEnvironment()) === 'production';

  if (error instanceof HttpException) {
    if (error.status >= 500) {
      options.logger?.error(error.message, {
        code: error.code,
        status: error.status,
        requestId,
        stack: error.stack,
      });
    }

    const envelope: ErrorEnvelope & { error: { stack?: string } } = {
      error: {
        code: error.code,
        message: error.message,
        ...(error.fields ? { fields: error.fields } : {}),
        ...(requestId ? { requestId } : {}),
        ...(!production && error.stack ? { stack: error.stack } : {}),
      },
    };

    return json(envelope, { status: error.status });
  }

  const message = error instanceof Error ? error.message : String(error);
  options.logger?.error('Unhandled error', { requestId, stack: error instanceof Error ? error.stack : message });

  const envelope: ErrorEnvelope & { error: { stack?: string } } = {
    error: {
      code: 'INTERNAL_ERROR',
      message: production ? 'Terjadi kesalahan internal.' : message,
      ...(requestId ? { requestId } : {}),
      ...(!production && error instanceof Error && error.stack ? { stack: error.stack } : {}),
    },
  };

  return json(envelope, { status: 500 });
}
