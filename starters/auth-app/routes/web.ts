import { randomBytes } from 'node:crypto';

import type { Application } from '@quoravel/core';
import type { Router } from '@quoravel/http';
import { TOKEN } from '@quoravel/contracts';
import type { Connection } from '@quoravel/orm';
import { rateLimit } from '@quoravel/security';

import { auth, csrf, hasher, renderPage, requireGuest, requireUser } from '../app/Support/app';
import type { UserRow } from '../app/Support/app';
import { securityConfig } from '../config';
import { LoginPage } from '../resources/ui/pages/login';
import { RegisterPage } from '../resources/ui/pages/register';
import { AccountPage } from '../resources/ui/pages/account';

let dummyPasswordHash: Promise<string> | undefined;

function getDummyPasswordHash(): Promise<string> {
  dummyPasswordHash ??= hasher.hash(randomBytes(32).toString('hex'));
  return dummyPasswordHash;
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function readString(input: Record<string, unknown>, key: string): string {
  const value = input[key];
  return typeof value === 'string' ? value.trim() : '';
}

export function registerWebRoutes(router: Router, _app: Application): void {
  router.get('/', async (ctx) => ctx.redirect((await auth(ctx).user()) ? '/account' : '/login'));

  router.get(
    '/login',
    async (ctx) =>
      renderPage(ctx, LoginPage({ csrfToken: csrf.token(ctx.session!), error: null, email: '' }), {
        title: 'Masuk',
      }),
    { middleware: [requireGuest] },
  );

  router.post(
    '/login',
    async (ctx) => {
      const input = (await ctx.input()) as Record<string, unknown>;
      const email = readString(input, 'email').toLowerCase();
      const password = typeof input.password === 'string' ? input.password : '';

      const db = ctx.container.resolve<Connection>(TOKEN.Database);
      const user = await db.table<UserRow>('users').where('email', email).first();
      const storedHash = user?.password ?? (await getDummyPasswordHash());
      const verification = await hasher.verifyAndRehash(password, storedHash);

      if (!user || !verification.valid) {
        return renderPage(
          ctx,
          LoginPage({ csrfToken: csrf.token(ctx.session!), error: 'Kredensial tidak cocok.', email }),
          { title: 'Masuk', status: 401 },
        );
      }

      if (verification.replacement) {
        await db.table<UserRow>('users').where('id', user.id).update({ password: verification.replacement });
      }

      await auth(ctx).login(user);
      ctx.session!.flash('status', `Selamat datang kembali, ${user.name}.`);
      return ctx.redirect('/account');
    },
    { middleware: [rateLimit({ limit: 10, trustedProxies: securityConfig.trustedProxies }), requireGuest] },
  );

  router.get(
    '/register',
    async (ctx) =>
      renderPage(
        ctx,
        RegisterPage({ csrfToken: csrf.token(ctx.session!), error: null, values: { name: '', email: '' } }),
        { title: 'Daftar' },
      ),
    { middleware: [requireGuest] },
  );

  router.post(
    '/register',
    async (ctx) => {
      const input = (await ctx.input()) as Record<string, unknown>;
      const name = readString(input, 'name');
      const email = readString(input, 'email').toLowerCase();
      const password = typeof input.password === 'string' ? input.password : '';

      if (name.length < 2 || !EMAIL.test(email) || password.length < 8) {
        return renderPage(
          ctx,
          RegisterPage({
            csrfToken: csrf.token(ctx.session!),
            error: 'Nama minimal 2 karakter, email valid, dan password minimal 8 karakter.',
            values: { name, email },
          }),
          { title: 'Daftar', status: 422 },
        );
      }

      const db = ctx.container.resolve<Connection>(TOKEN.Database);
      if (await db.table<UserRow>('users').where('email', email).first()) {
        return renderPage(
          ctx,
          RegisterPage({
            csrfToken: csrf.token(ctx.session!),
            error: 'Email sudah terdaftar.',
            values: { name, email },
          }),
          { title: 'Daftar', status: 422 },
        );
      }

      const rows = await db.table<UserRow>('users').insert({
        name,
        email,
        password: await hasher.hash(password),
        role: 'member',
        created_at: new Date().toISOString(),
      });

      await auth(ctx).login(rows[0]!);
      ctx.session!.flash('status', 'Akun berhasil dibuat.');
      return ctx.redirect('/account');
    },
    { middleware: [rateLimit({ limit: 5, trustedProxies: securityConfig.trustedProxies }), requireGuest] },
  );

  router.get(
    '/account',
    async (ctx) => {
      const user = (await auth(ctx).user())!;
      return renderPage(
        ctx,
        AccountPage({
          user,
          csrfToken: csrf.token(ctx.session!),
          status: ctx.session!.flashed<string>('status') ?? null,
          error: ctx.session!.flashed<string>('error') ?? null,
        }),
        { title: 'Akun' },
      );
    },
    { middleware: [requireUser] },
  );

  router.post(
    '/account',
    async (ctx) => {
      const current = (await auth(ctx).user())!;
      const input = (await ctx.input()) as Record<string, unknown>;
      const name = readString(input, 'name');
      const email = readString(input, 'email').toLowerCase();

      if (name.length < 2 || !EMAIL.test(email)) {
        ctx.session!.flash('error', 'Nama minimal 2 karakter dan email harus valid.');
        return ctx.redirect('/account');
      }

      const db = ctx.container.resolve<Connection>(TOKEN.Database);
      const existing = await db.table<UserRow>('users').where('email', email).first();
      if (existing && existing.id !== current.id) {
        ctx.session!.flash('error', 'Email sudah dipakai akun lain.');
        return ctx.redirect('/account');
      }

      await db.table('users').where('id', current.id).update({ name, email });
      ctx.session!.flash('status', 'Profil diperbarui.');
      return ctx.redirect('/account');
    },
    { middleware: [requireUser] },
  );

  router.post(
    '/account/password',
    async (ctx) => {
      const current = (await auth(ctx).user())!;
      const input = (await ctx.input()) as Record<string, unknown>;
      const currentPassword = typeof input.current_password === 'string' ? input.current_password : '';
      const newPassword = typeof input.password === 'string' ? input.password : '';

      const verification = await hasher.verifyAndRehash(currentPassword, current.password);
      if (!verification.valid) {
        ctx.session!.flash('error', 'Password saat ini tidak cocok.');
        return ctx.redirect('/account');
      }
      if (newPassword.length < 8) {
        ctx.session!.flash('error', 'Password baru minimal 8 karakter.');
        return ctx.redirect('/account');
      }

      const db = ctx.container.resolve<Connection>(TOKEN.Database);
      await db.table('users').where('id', current.id).update({ password: await hasher.hash(newPassword) });
      ctx.session!.flash('status', 'Password diperbarui.');
      return ctx.redirect('/account');
    },
    { middleware: [requireUser] },
  );

  router.post(
    '/logout',
    async (ctx) => {
      await auth(ctx).logout();
      ctx.session!.flash('status', 'Anda telah keluar.');
      return ctx.redirect('/login');
    },
    { middleware: [requireUser] },
  );
}
