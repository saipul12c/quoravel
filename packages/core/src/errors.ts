import type { ErrorCode } from '@quoravel/contracts';

/** Base class for every error raised by Quoravel packages. */
export class QuoravelError extends Error {
  constructor(
    message: string,
    readonly code: string = 'QUORAVEL_ERROR',
    options?: ErrorOptions,
  ) {
    super(message, options);
    this.name = new.target.name;
  }
}

/** An error that maps directly to an HTTP response. */
export class HttpException extends QuoravelError {
  constructor(
    readonly status: number,
    code: ErrorCode | (string & {}),
    message: string,
    readonly fields?: Record<string, string[]>,
    options?: ErrorOptions,
  ) {
    super(message, code, options);
  }
}

export class ValidationException extends HttpException {
  constructor(fields: Record<string, string[]>, message = 'Input tidak valid') {
    super(422, 'VALIDATION_ERROR', message, fields);
  }
}

export class NotFoundError extends HttpException {
  constructor(message = 'Resource tidak ditemukan') {
    super(404, 'NOT_FOUND', message);
  }
}

export class UnauthorizedError extends HttpException {
  constructor(message = 'Belum terautentikasi') {
    super(401, 'UNAUTHORIZED', message);
  }
}

export class SecurityException extends HttpException {
  constructor(code: ErrorCode | (string & {}) = 'FORBIDDEN', message = 'Akses ditolak', status = 403) {
    super(status, code, message);
  }
}
