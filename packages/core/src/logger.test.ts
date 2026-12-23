import { afterEach, describe, expect, it, vi } from 'vitest';
import { createLogger, redact } from './logger.js';

describe('redact', () => {
  it('redacts secrets embedded in context strings and database URLs', () => {
    const result = redact({
      note: 'password=inline-secret',
      url: 'postgres://quoravel:db-password@db.internal:5432/app',
      connectionString: 'postgres://user:another-secret@db.internal/app',
      nested: ['secret=inside-array'],
    }) as Record<string, unknown>;

    expect(result.note).toBe('password=[REDACTED]');
    expect(result.url).toBe('postgres://quoravel:[REDACTED]@db.internal:5432/app');
    expect(result.connectionString).toBe('[REDACTED]');
    expect((result.nested as string[])[0]).toBe('secret=[REDACTED]');
  });

  it('hides secret-looking keys recursively', () => {
    const result = redact({
      appKey: 'abc',
      nested: { password: 'p', token: 't', safe: 'visible' },
      list: [{ authorization: 'Bearer x' }, 'plain'],
      error: new Error('boom'),
    }) as Record<string, unknown>;

    expect(result.appKey).toBe('[REDACTED]');
    expect((result.nested as Record<string, unknown>).password).toBe('[REDACTED]');
    expect((result.nested as Record<string, unknown>).token).toBe('[REDACTED]');
    expect((result.nested as Record<string, unknown>).safe).toBe('visible');
    expect(((result.list as unknown[])[0] as Record<string, unknown>).authorization).toBe('[REDACTED]');
    expect(((result.list as unknown[])[1] as string)).toBe('plain');
    expect((result.error as Record<string, unknown>).message).toBe('boom');
    const unsafeError = redact(new Error('APP_KEY=secret-value token: abc123')) as Record<string, unknown>;
    expect(unsafeError.message).toBe('APP_KEY=[REDACTED] token: [REDACTED]');
    expect(unsafeError.message).not.toContain('secret-value');
    expect(unsafeError.message).not.toContain('abc123');
  });
});

describe('createLogger', () => {
  afterEach(() => vi.restoreAllMocks());

  it('writes structured JSON in production with redaction', () => {
    const writes: string[] = [];
    vi.spyOn(process.stdout, 'write').mockImplementation((chunk: string | Uint8Array) => {
      writes.push(String(chunk));
      return true;
    });

    const logger = createLogger({ env: 'production', level: 'info', bindings: { requestId: 'req_1' } });
    logger.info('permintaan diterima token=abc123', { password: 'rahasia', path: '/login' });

    expect(writes).toHaveLength(1);
    const parsed = JSON.parse(writes[0]!) as Record<string, unknown>;
    expect(parsed.level).toBe('info');
    expect(parsed.msg).toBe('permintaan diterima token=[REDACTED]');
    expect(writes[0]).not.toContain('abc123');
    expect(parsed.requestId).toBe('req_1');
    expect(parsed.password).toBe('[REDACTED]');
    expect(parsed.path).toBe('/login');
  });

  it('filters by level and supports child loggers', () => {
    const stdout: string[] = [];
    const stderr: string[] = [];
    vi.spyOn(process.stdout, 'write').mockImplementation((chunk: string | Uint8Array) => {
      stdout.push(String(chunk));
      return true;
    });
    vi.spyOn(process.stderr, 'write').mockImplementation((chunk: string | Uint8Array) => {
      stderr.push(String(chunk));
      return true;
    });

    const logger = createLogger({ level: 'warn' });
    logger.debug('debug');
    logger.info('info');
    logger.child({ requestId: 'r1' }).warn('warn');

    expect(stdout).toHaveLength(0);
    expect(stderr).toHaveLength(1);
    expect(stderr[0]).toContain('WARN');
    expect(stderr[0]).toContain('requestId=r1');
  });

  it('writes errors to stderr', () => {
    const stderr: string[] = [];
    vi.spyOn(process.stderr, 'write').mockImplementation((chunk: string | Uint8Array) => {
      stderr.push(String(chunk));
      return true;
    });

    createLogger().error('gagal');
    expect(stderr[0]).toContain('ERROR');
  });
});
