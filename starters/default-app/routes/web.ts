import { randomBytes } from 'node:crypto';
import { getApplicationEnvironment } from '@quoravel/core';
import type { Application } from '@quoravel/core';
import type { Router } from '@quoravel/http';
import { TOKEN } from '@quoravel/contracts';
import { createRpcHandler } from '@quoravel/bridge/server';
import { createActionManifest, v } from '@quoravel/bridge';
import { rateLimit } from '@quoravel/security';
import type { Connection } from '@quoravel/orm';
import { HomePage } from '../resources/ui/pages/home';
import { LoginPage } from '../resources/ui/pages/login';
import { renderPage } from '../app/Support/page';
import { auth, requireUser } from '../app/Support/auth';
import type { UserRow } from '../app/Support/auth';
import { csrf } from '../app/Support/csrf';
import { hasher } from '../app/Support/hash';
import { TodoRepository } from '../app/Models/Todo';
import { todoActions } from '../app/Actions/todo';
import { securityConfig } from '../config/security';
import { ai, defaultAIModel } from '../app/Support/ai';

let dummyPasswordHash: Promise<string> | undefined;

function getDummyPasswordHash(): Promise<string> {
  dummyPasswordHash ??= hasher.hash(randomBytes(32).toString('hex'));
  return dummyPasswordHash;
}

export function registerWebRoutes(router: Router, app: Application): void {
  const environment = getApplicationEnvironment();
  const rpc = createRpcHandler({
    manifest: createActionManifest(Object.values(todoActions)),
    env: environment,
    logger: app.logger,
  });

  const loginSchema = v.object({
    email: v.string({ email: true, trim: true, max: 254 }),
    password: v.string({ min: 1, max: 1024 }),
  });

  router.get('/', async (ctx) => {
    const session = ctx.session!;
    const user = await auth(ctx).user();
    const todos = await ctx.container.resolve(TodoRepository).all();
    return renderPage(
      ctx,
      HomePage({
        todos,
        user,
        csrfToken: csrf.token(session),
        status: session.flashed<string>('status') ?? null,
        error: session.flashed<string>('error') ?? null,
      }),
      { title: 'Beranda', state: { todos, csrfToken: csrf.token(session) } },
    );
  }, { middleware: [requireUser] });

  router.get('/login', async (ctx) => {
    if (await auth(ctx).user()) return ctx.redirect('/');
    return renderPage(ctx, LoginPage({ csrfToken: csrf.token(ctx.session!), error: null }), { title: 'Masuk' });
  });

  router.post(
    '/login',
    async (ctx) => {
      const parsed = loginSchema.parse(await ctx.input());
      if (!parsed.ok) {
        return renderPage(
          ctx,
          LoginPage({ csrfToken: csrf.token(ctx.session!), error: 'Email dan password wajib diisi dengan benar.' }),
          { title: 'Masuk', status: 422 },
        );
      }

      const db = ctx.container.resolve<Connection>(TOKEN.Database);
      const user = await db.table<UserRow>('users').where('email', parsed.value.email).first();
      // Verify against a same-policy dummy hash when the account does not exist,
      // avoiding an obvious timing difference that enables email enumeration.
      const storedHash = user?.password ?? await getDummyPasswordHash();
      const verification = await hasher.verifyAndRehash(parsed.value.password, storedHash);

      if (!user || !verification.valid) {
        return renderPage(
          ctx,
          LoginPage({ csrfToken: csrf.token(ctx.session!), error: 'Kredensial tidak cocok.', email: parsed.value.email }),
          { title: 'Masuk', status: 401 },
        );
      }

      // Persist an upgraded hash only after the password has been verified.
      if (verification.replacement) {
        await db.table<UserRow>('users').where('id', user.id).update({ password: verification.replacement });
      }

      await auth(ctx).login(user);
      ctx.session!.flash('status', `Selamat datang, ${user.name}.`);
      return ctx.redirect('/');
    },
    { middleware: [rateLimit({ limit: 10, trustedProxies: securityConfig.trustedProxies })] },
  );

  router.post('/logout', async (ctx) => {
    await auth(ctx).logout();
    return ctx.redirect('/');
  }, { middleware: [requireUser] });

  router.post('/todos', async (ctx) => {
    const session = ctx.session!;
    const parsed = v.object({ title: v.string({ min: 1, max: 200, trim: true }) }).parse(await ctx.input());
    if (!parsed.ok) {
      session.flash('error', 'Judul todo tidak valid (1-200 karakter).');
      return ctx.redirect('/');
    }
    await ctx.container.resolve(TodoRepository).create(parsed.value.title);
    session.flash('status', 'Todo ditambahkan.');
    return ctx.redirect('/');
  }, { middleware: [requireUser] });


  // Local QAE inference endpoint: authenticated server-side proxy, never exposes the QAE token.
  router.post('/api/ai/chat', async (ctx) => {
    const parsed = v.object({
      prompt: v.string({ min: 1, max: 8000, trim: true }),
    }).parse(await ctx.input());
    if (!parsed.ok) {
      return ctx.json({ ok: false, error: 'Prompt tidak valid.' }, { status: 422 });
    }
    try {
      const result = await ai.complete({
        model: defaultAIModel,
        messages: [{ role: 'user', content: parsed.value.prompt }],
      });
      return ctx.json({ ok: true, data: { content: result.content } });
    } catch {
      return ctx.json({ ok: false, error: 'Layanan AI lokal tidak tersedia.' }, { status: 502 });
    }
  }, {
    middleware: [
      requireUser,
      rateLimit({ limit: 10, trustedProxies: securityConfig.trustedProxies }),
    ],
  });

  // Bridge RPC endpoint: the hash identifies the action (not a secret).
  router.post('/_quoravel/rpc/:hash', rpc, {
    middleware: [rateLimit({ limit: 60, trustedProxies: securityConfig.trustedProxies })],
  });
}
