import { randomBytes } from 'node:crypto';

import type { Application } from '@quoravel/core';
import type { Router } from '@quoravel/http';
import { TOKEN } from '@quoravel/contracts';
import type { Connection } from '@quoravel/orm';
import { rateLimit } from '@quoravel/security';

import { auth, csrf, hasher, renderPage, requireAdmin, requireUser } from '../app/Support/app';
import type { UserRow } from '../app/Support/app';
import { securityConfig } from '../config';
import { LoginPage } from '../resources/ui/pages/login';
import { DashboardPage } from '../resources/ui/pages/dashboard';
import { UsersPage } from '../resources/ui/pages/users';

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
  router.get('/login', async (ctx) => {
    if (await auth(ctx).user()) return ctx.redirect('/');
    return renderPage(
      ctx,
      LoginPage({ csrfToken: csrf.token(ctx.session!), error: null, email: '' }),
      { title: 'Masuk Admin' },
    );
  });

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
          { title: 'Masuk Admin', status: 401 },
        );
      }

      if (verification.replacement) {
        await db.table<UserRow>('users').where('id', user.id).update({
          password: verification.replacement,
        });
      }

      await auth(ctx).login(user);
      ctx.session!.flash('status', `Selamat datang, ${user.name}.`);
      return ctx.redirect('/');
    },
    { middleware: [rateLimit({ limit: 10, trustedProxies: securityConfig.trustedProxies })] },
  );

  router.post(
    '/logout',
    async (ctx) => {
      await auth(ctx).logout();
      return ctx.redirect('/login');
    },
    { middleware: [requireUser] },
  );

  router.get('/', async (ctx) => {
    const user = await auth(ctx).user();
    if (!user) return ctx.redirect('/login');
    if (user.role !== 'admin') {
      return ctx.text('Butuh akses administrator.', { status: 403 });
    }

    const db = ctx.container.resolve<Connection>(TOKEN.Database);
    const totalUsers = await db.table<UserRow>('users').count();
    const adminCount = await db.table<UserRow>('users').where('role', 'admin').count();
    const latest = await db.table<UserRow>('users').orderBy('id', 'desc').limit(5).get();

    return renderPage(
      ctx,
      DashboardPage({
        user,
        csrfToken: csrf.token(ctx.session!),
        stats: { users: totalUsers, admins: adminCount },
        latest,
        status: ctx.session!.flashed<string>('status') ?? null,
        error: ctx.session!.flashed<string>('error') ?? null,
      }),
      { title: 'Dashboard' },
    );
  });

  router.get(
    '/admin/users',
    async (ctx) => {
      const user = (await auth(ctx).user())!;
      const db = ctx.container.resolve<Connection>(TOKEN.Database);
      const users = await db.table<UserRow>('users').orderBy('id', 'asc').get();

      return renderPage(
        ctx,
        UsersPage({
          user,
          userId: user.id,
          csrfToken: csrf.token(ctx.session!),
          users,
          status: ctx.session!.flashed<string>('status') ?? null,
          error: ctx.session!.flashed<string>('error') ?? null,
        }),
        { title: 'Pengguna' },
      );
    },
    { middleware: [requireUser, requireAdmin] },
  );

  router.post(
    '/admin/users',
    async (ctx) => {
      const input = (await ctx.input()) as Record<string, unknown>;
      const name = readString(input, 'name');
      const email = readString(input, 'email').toLowerCase();
      const password = typeof input.password === 'string' ? input.password : '';
      const role = readString(input, 'role') === 'admin' ? 'admin' : 'member';

      if (name.length < 2 || !EMAIL.test(email) || password.length < 8) {
        ctx.session!.flash('error', 'Nama minimal 2 karakter, email valid, dan password minimal 8 karakter.');
        return ctx.redirect('/admin/users');
      }

      const db = ctx.container.resolve<Connection>(TOKEN.Database);
      if (await db.table<UserRow>('users').where('email', email).first()) {
        ctx.session!.flash('error', 'Email sudah terdaftar.');
        return ctx.redirect('/admin/users');
      }

      await db.table('users').insert({
        name,
        email,
        password: await hasher.hash(password),
        role,
        created_at: new Date().toISOString(),
      });

      ctx.session!.flash('status', `Pengguna "${name}" dibuat.`);
      return ctx.redirect('/admin/users');
    },
    { middleware: [requireUser, requireAdmin] },
  );

  router.post(
    '/admin/users/:id/delete',
    async (ctx) => {
      const current = (await auth(ctx).user())!;
      const id = Number(ctx.param('id'));

      if (!Number.isInteger(id)) {
        ctx.session!.flash('error', 'ID pengguna tidak valid.');
        return ctx.redirect('/admin/users');
      }
      if (id === current.id) {
        ctx.session!.flash('error', 'Tidak dapat menghapus akun sendiri.');
        return ctx.redirect('/admin/users');
      }

      const db = ctx.container.resolve<Connection>(TOKEN.Database);
      const target = await db.table<UserRow>('users').where('id', id).first();
      if (!target) {
        ctx.session!.flash('error', 'Pengguna tidak ditemukan.');
        return ctx.redirect('/admin/users');
      }

      if (target.role === 'admin') {
        const adminCount = await db.table<UserRow>('users').where('role', 'admin').count();
        if (adminCount <= 1) {
          ctx.session!.flash('error', 'Administrator terakhir tidak dapat dihapus.');
          return ctx.redirect('/admin/users');
        }
      }

      await db.table('users').where('id', id).delete();
      ctx.session!.flash('status', `Pengguna "${target.name}" dihapus.`);
      return ctx.redirect('/admin/users');
    },
    { middleware: [requireUser, requireAdmin] },
  );
}
