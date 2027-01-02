import { randomBytes } from 'node:crypto';

import type { Application } from '@quoravel/core';
import type { Router } from '@quoravel/http';
import { TOKEN } from '@quoravel/contracts';
import type { Connection } from '@quoravel/orm';
import { rateLimit } from '@quoravel/security';

import {
  auth,
  csrf,
  hasher,
  renderPage,
  requireTeamMember,
  requireUser,
  slugify,
} from '../app/Support/app';
import type { UserRow } from '../app/Support/app';
import { securityConfig } from '../config';
import { LandingPage } from '../resources/ui/pages/landing';
import { LoginPage } from '../resources/ui/pages/login';
import { DashboardPage } from '../resources/ui/pages/dashboard';
import { TeamPage } from '../resources/ui/pages/team';
import { BillingPage } from '../resources/ui/pages/billing';

export interface TeamRow {
  id: number;
  name: string;
  slug: string;
  plan: string;
  owner_id: number;
  created_at: string;
}

export interface TeamMemberRow {
  team_id: number;
  user_id: number;
  role: string;
  joined_at: string;
}

export const PLANS = ['free', 'pro', 'enterprise'] as const;
export type Plan = (typeof PLANS)[number];

function isPlan(value: unknown): value is Plan {
  return typeof value === 'string' && (PLANS as readonly string[]).includes(value);
}

let dummyPasswordHash: Promise<string> | undefined;

function getDummyPasswordHash(): Promise<string> {
  dummyPasswordHash ??= hasher.hash(randomBytes(32).toString('hex'));
  return dummyPasswordHash;
}

function readString(input: Record<string, unknown>, key: string): string {
  const value = input[key];
  return typeof value === 'string' ? value.trim() : '';
}

/** Teams (with membership role) for a user. */
async function teamsForUser(
  db: Connection,
  userId: number,
): Promise<Array<TeamRow & { member_role: string }>> {
  const memberships = await db
    .table<TeamMemberRow>('team_members')
    .where('user_id', userId)
    .get();

  const teams: Array<TeamRow & { member_role: string }> = [];
  for (const membership of memberships) {
    const team = await db.table<TeamRow>('teams').where('id', membership.team_id).first();
    if (team) teams.push({ ...team, member_role: membership.role });
  }
  return teams;
}

export function registerWebRoutes(router: Router, _app: Application): void {
  router.get('/', async (ctx) =>
    renderPage(ctx, LandingPage({ user: await auth(ctx).user() }), { title: 'Quoravel SaaS' }),
  );

  router.get('/login', async (ctx) => {
    if (await auth(ctx).user()) return ctx.redirect('/dashboard');
    return renderPage(ctx, LoginPage({ csrfToken: csrf.token(ctx.session!), error: null, email: '' }), {
      title: 'Masuk',
    });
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
          { title: 'Masuk', status: 401 },
        );
      }

      if (verification.replacement) {
        await db.table<UserRow>('users').where('id', user.id).update({ password: verification.replacement });
      }

      await auth(ctx).login(user);
      return ctx.redirect('/dashboard');
    },
    { middleware: [rateLimit({ limit: 10, trustedProxies: securityConfig.trustedProxies })] },
  );

  router.post(
    '/logout',
    async (ctx) => {
      await auth(ctx).logout();
      return ctx.redirect('/');
    },
    { middleware: [requireUser] },
  );

  router.get(
    '/dashboard',
    async (ctx) => {
      const user = (await auth(ctx).user())!;
      const db = ctx.container.resolve<Connection>(TOKEN.Database);
      const teams = await teamsForUser(db, user.id);

      return renderPage(
        ctx,
        DashboardPage({
          user,
          teams,
          csrfToken: csrf.token(ctx.session!),
          status: ctx.session!.flashed<string>('status') ?? null,
          error: ctx.session!.flashed<string>('error') ?? null,
        }),
        { title: 'Dashboard' },
      );
    },
    { middleware: [requireUser] },
  );

  router.post(
    '/teams',
    async (ctx) => {
      const user = (await auth(ctx).user())!;
      const input = (await ctx.input()) as Record<string, unknown>;
      const name = readString(input, 'name');

      if (name.length < 2 || name.length > 80) {
        ctx.session!.flash('error', 'Nama tim harus terdiri dari 2–80 karakter.');
        return ctx.redirect('/dashboard');
      }

      const db = ctx.container.resolve<Connection>(TOKEN.Database);
      const now = new Date().toISOString();
      await db.transaction(async (transaction) => {
        const rows = await transaction.table<TeamRow>('teams').insert({
          name,
          slug: slugify(name, randomBytes(3).toString('hex')),
          plan: 'free',
          owner_id: user.id,
          created_at: now,
        });
        const team = rows[0];
        if (!team) throw new Error('Pembuatan tim tidak mengembalikan record.');

        await transaction.table('team_members').insert({
          team_id: team.id,
          user_id: user.id,
          role: 'owner',
          joined_at: now,
        });
      });

      ctx.session!.flash('status', `Tim "${name}" dibuat.`);
      return ctx.redirect('/dashboard');
    },
    { middleware: [requireUser] },
  );

  router.get(
    '/teams/:teamId',
    async (ctx) => {
      const teamId = Number(ctx.param('teamId'));
      const user = (await auth(ctx).user())!;
      const db = ctx.container.resolve<Connection>(TOKEN.Database);

      const team = await db.table<TeamRow>('teams').where('id', teamId).first();
      if (!team) return ctx.redirect('/dashboard');

      const memberships = await db.table<TeamMemberRow>('team_members').where('team_id', teamId).get();
      const members: Array<{ user: UserRow; role: string }> = [];
      for (const membership of memberships) {
        const member = await db.table<UserRow>('users').where('id', membership.user_id).first();
        if (member) members.push({ user: member, role: membership.role });
      }

      const membership = (ctx.state.get('membership') as TeamMemberRow | undefined)?.role ?? 'member';

      return renderPage(
        ctx,
        TeamPage({
          team,
          members,
          currentUser: user,
          membershipRole: membership,
          csrfToken: csrf.token(ctx.session!),
          status: ctx.session!.flashed<string>('status') ?? null,
          error: ctx.session!.flashed<string>('error') ?? null,
        }),
        { title: team.name },
      );
    },
    { middleware: [requireUser, requireTeamMember] },
  );

  router.get(
    '/billing',
    async (ctx) => {
      const user = (await auth(ctx).user())!;
      const db = ctx.container.resolve<Connection>(TOKEN.Database);
      const teams = await teamsForUser(db, user.id);

      return renderPage(
        ctx,
        BillingPage({
          user,
          teams,
          plans: [...PLANS],
          csrfToken: csrf.token(ctx.session!),
          status: ctx.session!.flashed<string>('status') ?? null,
          error: ctx.session!.flashed<string>('error') ?? null,
        }),
        { title: 'Billing' },
      );
    },
    { middleware: [requireUser] },
  );

  router.post(
    '/billing/:teamId/plan',
    async (ctx) => {
      const input = (await ctx.input()) as Record<string, unknown>;
      const plan = input.plan;

      if (!isPlan(plan)) {
        ctx.session!.flash('error', 'Paket tidak dikenal.');
        return ctx.redirect('/billing');
      }

      const membership = ctx.state.get('membership') as TeamMemberRow | undefined;
      if (membership?.role !== 'owner') {
        ctx.session!.flash('error', 'Hanya owner tim yang dapat mengubah paket.');
        return ctx.redirect('/billing');
      }

      const db = ctx.container.resolve<Connection>(TOKEN.Database);
      await db.table('teams').where('id', Number(ctx.param('teamId'))).update({ plan });
      ctx.session!.flash('status', `Paket diubah ke ${plan}.`);
      return ctx.redirect('/billing');
    },
    { middleware: [requireUser, requireTeamMember] },
  );
}
