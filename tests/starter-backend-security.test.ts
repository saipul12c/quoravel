import { afterEach, describe, expect, it, vi } from 'vitest';
import type { HttpContextContract } from '@quoravel/contracts';
import { requireApiWriteToken } from '../starters/backend-app/app/Support/auth.js';

afterEach(() => {
  vi.unstubAllEnvs();
});

function run(authorization?: string): Promise<Response> {
  const headers = new Headers();
  if (authorization) headers.set('authorization', authorization);
  const context = { request: { headers } } as unknown as HttpContextContract;
  return requireApiWriteToken(context, async () => new Response('ok'));
}

describe('backend-app write token guard', () => {
  it('allows unauthenticated writes only outside production when no token is configured', async () => {
    vi.stubEnv('APP_ENV', 'test');
    vi.stubEnv('API_WRITE_TOKEN', '');
    expect(await (await run()).text()).toBe('ok');
  });

  it('rejects production startup requests when the token is missing', async () => {
    vi.stubEnv('APP_ENV', 'production');
    vi.stubEnv('API_WRITE_TOKEN', '');
    await expect(run()).rejects.toThrow(/API_WRITE_TOKEN wajib diisi/);
  });

  it('rejects missing and incorrect bearer tokens', async () => {
    vi.stubEnv('APP_ENV', 'production');
    vi.stubEnv('API_WRITE_TOKEN', 'correct-secret');
    await expect(run()).rejects.toMatchObject({ status: 401, code: 'UNAUTHORIZED' });
    await expect(run('Bearer incorrect-secret')).rejects.toMatchObject({ status: 401, code: 'UNAUTHORIZED' });
  });

  it('accepts a matching bearer token', async () => {
    vi.stubEnv('APP_ENV', 'production');
    vi.stubEnv('API_WRITE_TOKEN', 'correct-secret');
    expect(await (await run('Bearer correct-secret')).text()).toBe('ok');
  });
});
