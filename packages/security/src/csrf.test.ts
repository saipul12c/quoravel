import { describe, expect, it } from 'vitest';
import { Application } from '@quoravel/core';
import { HttpContext, compose } from '@quoravel/http';
import { CsrfManager, csrfMiddleware } from './csrf.js';
import { Session } from './session.js';

const makeSession = (): Session =>
  new Session('session-1', { values: {}, createdAt: 0, lastActivity: 0 });

const makeCtx = (session: Session | null, init: RequestInit = {}): HttpContext => {
  const ctx = new HttpContext(new Request('http://localhost/form', init), new Application());
  ctx.session = session;
  return ctx;
};

describe('CsrfManager', () => {
  it('generates a stable token, validates it and rotates', () => {
    const session = makeSession();
    const csrf = new CsrfManager();

    const token = csrf.token(session);
    expect(csrf.token(session)).toBe(token);
    expect(csrf.validate(session, token)).toBe(true);
    expect(csrf.validate(session, 'salah')).toBe(false);

    const rotated = csrf.rotate(session);
    expect(rotated).not.toBe(token);
    expect(csrf.validate(session, token)).toBe(false);
    expect(csrf.validate(session, rotated)).toBe(true);
  });

  it('never validates without a session token', () => {
    expect(new CsrfManager().validate(makeSession(), 'x')).toBe(false);
  });
});

describe('csrfMiddleware', () => {
  const csrf = new CsrfManager();
  const run = compose([csrfMiddleware(csrf)], async () => new Response('ok'));

  it('allows safe methods without a token', async () => {
    const response = await run(makeCtx(makeSession()));
    expect(await response.text()).toBe('ok');
  });

  it('rejects mutations without a token', async () => {
    await expect(run(makeCtx(makeSession(), { method: 'POST' }))).rejects.toThrow(/CSRF/);
  });

  it('rejects mutations when session is missing', async () => {
    await expect(run(makeCtx(null, { method: 'POST' }))).rejects.toThrow(/Session/);
  });

  it('accepts a valid header token', async () => {
    const session = makeSession();
    const token = csrf.token(session);
    const response = await run(
      makeCtx(session, { method: 'POST', headers: { 'x-csrf-token': token } }),
    );
    expect(await response.text()).toBe('ok');
  });

  it('accepts a valid form field token', async () => {
    const session = makeSession();
    const token = csrf.token(session);
    const body = new URLSearchParams({ _token: token }).toString();
    const response = await run(
      makeCtx(session, {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body,
      }),
    );
    expect(await response.text()).toBe('ok');
  });

  it('reports a malformed body as 400 instead of a CSRF failure', async () => {
    await expect(
      run(
        makeCtx(makeSession(), {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: '{invalid',
        }),
      ),
    ).rejects.toThrow(/JSON/);
  });
});
