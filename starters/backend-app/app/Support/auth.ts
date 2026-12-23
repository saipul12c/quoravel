import { createHash, timingSafeEqual } from 'node:crypto';

import type { Middleware } from '@quoravel/contracts';
import { UnauthorizedError, getApplicationEnvironment } from '@quoravel/core';

/** Requires a configured bearer token for production write operations. */
export const requireApiWriteToken: Middleware = async (ctx, next) => {
  const expected = process.env.API_WRITE_TOKEN?.trim();
  if (!expected) {
    if (getApplicationEnvironment() === 'production') {
      throw new Error('API_WRITE_TOKEN wajib diisi di production.');
    }
    return next();
  }

  const authorization = ctx.request.headers.get('authorization') ?? '';
  const match = /^Bearer\\s+(.+)$/i.exec(authorization);
  const provided = match?.[1]?.trim() ?? '';
  const expectedDigest = createHash('sha256').update(expected, 'utf8').digest();
  const providedDigest = createHash('sha256').update(provided, 'utf8').digest();

  if (!provided || !timingSafeEqual(expectedDigest, providedDigest)) {
    throw new UnauthorizedError('Bearer token tidak valid atau tidak tersedia.');
  }

  return next();
};
