import { describe, expect, it } from 'vitest';
import { accepted, apiResource, bearerToken, created, fail, noContent, ok, paginate, unauthorized } from './index.js';
describe('API response helpers', () => {
  it('creates JSON envelopes and status-specific responses', async () => {
    const response = ok({ id: 1 }, { traceId: 't1' });
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ data: { id: 1 }, meta: { traceId: 't1' } });
    expect(created({ id: 2 }).status).toBe(201);
    expect(accepted({ id: 3 }).status).toBe(202);
    expect(noContent().status).toBe(204);
    expect(unauthorized().status).toBe(401);
    expect(fail('BAD', 'Invalid', 422).status).toBe(422);
  });
  it('paginates data and transforms resources', () => {
    expect(paginate([1, 2], { page: 2, perPage: 2, total: 3 }).meta).toMatchObject({ currentPage: 2, lastPage: 2, from: 3, to: 3 });
    expect(apiResource({ value: 2 }, (value) => ({ value: value.value * 2 })).toJSON()).toEqual({ value: 4 });
  });
  it('extracts bearer tokens case-insensitively', () => {
    const ctx = { request: { headers: new Headers({ authorization: 'bEaReR abc.def' }) } } as never;
    expect(bearerToken(ctx)).toBe('abc.def');
    expect(bearerToken({ request: { headers: new Headers() } } as never)).toBeNull();
  });
});