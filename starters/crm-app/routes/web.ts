import { randomBytes } from 'node:crypto';
import type { Application } from '@quoravel/core';
import type { Router } from '@quoravel/http';
import { TOKEN } from '@quoravel/contracts';
import type { Connection } from '@quoravel/orm';
import { rateLimit } from '@quoravel/security';
import { h } from '@quoravel/ui';
import { auth, csrf, hasher, renderPage, requireTeamMember, requireUser } from '../app/Support/app';
import type { UserRow } from '../app/Support/app';
import { securityConfig } from '../config';
import { layout } from '../resources/ui/layouts/base';
import { LoginPage } from '../resources/ui/pages/login';

interface Team { id: number; name: string; slug: string; owner_id: number; created_at: string; }
interface Member { team_id: number; user_id: number; role: string; joined_at: string; }
interface Company { id: number; team_id: number; name: string; website: string | null; industry: string | null; created_at: string; }
interface Contact { id: number; team_id: number; company_id: number | null; name: string; email: string | null; phone: string | null; title: string | null; created_at: string; }
interface Deal { id: number; team_id: number; contact_id: number | null; title: string; amount_minor: number; currency: string; stage: string; created_at: string; updated_at: string; }
interface Activity { id: number; team_id: number; contact_id: number | null; deal_id: number | null; kind: string; subject: string; notes: string | null; created_by: number; created_at: string; }
const STAGES = ['lead', 'qualified', 'proposal', 'won', 'lost'] as const, KINDS = ['call', 'meeting', 'email', 'note'] as const;
let dummyHash: Promise<string> | undefined;
const str = (data: Record<string, unknown>, key: string) => typeof data[key] === 'string' ? (data[key] as string).trim() : '';
const idOf = (value: string | undefined) => { const id = Number(value ?? ''); return Number.isSafeInteger(id) && id > 0 ? id : 0; };
const emailOk = (value: string) => value.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
const inList = (value: string, list: readonly string[]) => list.includes(value);
function page(ctx: Parameters<typeof renderPage>[0], title: string, user: UserRow | null, children: Parameters<typeof layout>[0]['children']): Response {
  return renderPage(ctx, layout({ title, csrfToken: ctx.session ? csrf.token(ctx.session) : '', user, status: ctx.session?.flashed<string>('status') ?? null, error: ctx.session?.flashed<string>('error') ?? null, children }), { title });
}
function table(title: string, headers: string[], rows: string[][]) {
  const bodyRows = rows.length
    ? rows.map((row) => h('tr', {}, row.map((cell) => h('td', {}, cell))))
    : [h('tr', {}, h('td', { colSpan: headers.length }, 'Belum ada data.'))];
  return h('section', { class: 'card' }, h('h2', {}, title), h('table', { class: 'table' },
    h('thead', {}, h('tr', {}, headers.map((x) => h('th', {}, x)))), h('tbody', {}, bodyRows)));
}
function input(name: string, label: string, type = 'text') { return h('label', { class: 'field' }, h('span', {}, label), h('input', { class: 'input', name, type, required: true })); }
async function dummyPasswordHash() { dummyHash ??= hasher.hash(randomBytes(32).toString('hex')); return dummyHash; }

export function registerWebRoutes(router: Router, _app: Application): void {
  router.get('/', async (ctx) => { const user = await auth(ctx).user(); return page(ctx, 'Quoravel CRM', user, h('section', { class: 'hero' }, h('p', { class: 'eyebrow' }, 'CUSTOMER RELATIONSHIP MANAGEMENT'), h('h1', {}, 'Pelanggan, pipeline, dan aktivitas dalam satu workspace'), h('p', { class: 'lead' }, 'CRM multi-workspace dengan data pelanggan terisolasi.'), h('a', { class: 'btn btn-primary', href: user ? '/dashboard' : '/login' }, user ? 'Buka CRM' : 'Masuk'))); });
  router.get('/login', async (ctx) => { if (await auth(ctx).user()) return ctx.redirect('/dashboard'); return renderPage(ctx, LoginPage({ csrfToken: csrf.token(ctx.session!), error: null, email: '' }), { title: 'Masuk CRM' }); });
  router.post('/login', async (ctx) => {
    const data = await ctx.input() as Record<string, unknown>, email = str(data, 'email').toLowerCase(), password = typeof data.password === 'string' ? data.password : '';
    const db = ctx.container.resolve<Connection>(TOKEN.Database), user = await db.table<UserRow>('users').where('email', email).first();
    const result = await hasher.verifyAndRehash(password, user?.password ?? await dummyPasswordHash());
    if (!user || !result.valid) return renderPage(ctx, LoginPage({ csrfToken: csrf.token(ctx.session!), error: 'Kredensial tidak cocok.', email }), { title: 'Masuk CRM', status: 401 });
    if (result.replacement) await db.table<UserRow>('users').where('id', user.id).update({ password: result.replacement });
    await auth(ctx).login(user); return ctx.redirect('/dashboard');
  }, { middleware: [rateLimit({ limit: 10, trustedProxies: securityConfig.trustedProxies })] });
  router.post('/logout', async (ctx) => { await auth(ctx).logout(); return ctx.redirect('/'); }, { middleware: [requireUser] });
  router.get('/dashboard', async (ctx) => {
    const user = (await auth(ctx).user())!, db = ctx.container.resolve<Connection>(TOKEN.Database), memberships = await db.table<Member>('team_members').where('user_id', user.id).get(), teams: Team[] = [];
    for (const membership of memberships) { const team = await db.table<Team>('teams').where('id', membership.team_id).first(); if (team) teams.push(team); }
    return page(ctx, 'Workspace CRM', user, h('section', { class: 'card' }, h('h1', {}, 'Workspace CRM'), teams.map((team) => h('p', {}, h('a', { href: '/teams/' + team.id }, team.name))), teams.length ? null : h('p', {}, 'Belum ada workspace.')));
  }, { middleware: [requireUser] });
  router.get('/teams/:teamId', async (ctx) => {
    const teamId = idOf(ctx.param('teamId')), user = (await auth(ctx).user())!, db = ctx.container.resolve<Connection>(TOKEN.Database), team = await db.table<Team>('teams').where('id', teamId).first();
    if (!team) return ctx.redirect('/dashboard');
    const member = ctx.state.get('membership') as Member, token = csrf.token(ctx.session!);
    const companies = (await db.table<Company>('companies').where('team_id', teamId).get()).slice(0, 50);
    const contacts = (await db.table<Contact>('contacts').where('team_id', teamId).get()).slice(0, 50);
    const deals = (await db.table<Deal>('deals').where('team_id', teamId).get()).slice(0, 50);
    const activities = (await db.table<Activity>('activities').where('team_id', teamId).get()).slice(0, 50);
    return renderPage(ctx, layout({ title: team.name, csrfToken: token, user, status: ctx.session!.flashed<string>('status') ?? null, error: ctx.session!.flashed<string>('error') ?? null, children: [
      h('div', { class: 'toolbar' }, h('div', {}, h('p', { class: 'eyebrow' }, 'CRM WORKSPACE'), h('h1', {}, team.name), h('p', { class: 'muted' }, 'Peran: ' + member.role))),
      h('section', { class: 'card' }, h('h2', {}, 'Tambah perusahaan'), h('form', { method: 'post', action: '/teams/' + teamId + '/companies', class: 'row' }, h('input', { type: 'hidden', name: '_token', value: token }), input('name', 'Nama'), input('website', 'Website'), input('industry', 'Industri'), h('button', { class: 'btn btn-primary', type: 'submit' }, 'Simpan'))),
      h('section', { class: 'card' }, h('h2', {}, 'Tambah kontak'), h('form', { method: 'post', action: '/teams/' + teamId + '/contacts', class: 'row' }, h('input', { type: 'hidden', name: '_token', value: token }), input('name', 'Nama'), input('email', 'Email', 'email'), input('phone', 'Telepon'), input('title', 'Jabatan'), h('input', { class: 'input', name: 'company_id', placeholder: 'ID perusahaan opsional' }), h('button', { class: 'btn btn-primary', type: 'submit' }, 'Simpan'))),
      h('section', { class: 'card' }, h('h2', {}, 'Tambah peluang'), h('form', { method: 'post', action: '/teams/' + teamId + '/deals', class: 'row' }, h('input', { type: 'hidden', name: '_token', value: token }), input('title', 'Nama peluang'), h('input', { class: 'input', name: 'amount', type: 'number', min: '0', max: '9000000000000', required: true, placeholder: 'Nominal' }), h('select', { class: 'input', name: 'currency' }, h('option', { value: 'IDR' }, 'IDR'), h('option', { value: 'USD' }, 'USD')), h('select', { class: 'input', name: 'stage' }, STAGES.map((x) => h('option', { value: x }, x))), h('input', { class: 'input', name: 'contact_id', placeholder: 'ID kontak opsional' }), h('button', { class: 'btn btn-primary', type: 'submit' }, 'Simpan'))),
      table('Perusahaan', ['ID', 'Nama', 'Website', 'Industri'], companies.map((x) => [String(x.id), x.name, x.website ?? '—', x.industry ?? '—'])),
      table('Kontak', ['ID', 'Nama', 'Email', 'Telepon'], contacts.map((x) => [String(x.id), x.name, x.email ?? '—', x.phone ?? '—'])),
      table('Pipeline peluang', ['ID', 'Peluang', 'Nilai', 'Tahap'], deals.map((x) => [String(x.id), x.title, x.amount_minor + ' ' + x.currency, x.stage])),
      h('section', { class: 'card' }, h('h2', {}, 'Perbarui tahap deal'), h('form', { method: 'post', action: '/teams/' + teamId + '/deals/stage', class: 'row' }, h('input', { type: 'hidden', name: '_token', value: token }), input('deal_id', 'ID deal', 'number'), h('select', { class: 'input', name: 'stage' }, STAGES.map((x) => h('option', { value: x }, x))), h('button', { class: 'btn btn-primary', type: 'submit' }, 'Perbarui'))),
      h('section', { class: 'card' }, h('h2', {}, 'Catat aktivitas'), h('form', { method: 'post', action: '/teams/' + teamId + '/activities', class: 'row' }, h('input', { type: 'hidden', name: '_token', value: token }), h('select', { class: 'input', name: 'kind' }, KINDS.map((x) => h('option', { value: x }, x))), input('subject', 'Subjek'), h('input', { class: 'input', name: 'contact_id', placeholder: 'ID kontak' }), h('input', { class: 'input', name: 'deal_id', placeholder: 'ID deal' }), h('button', { class: 'btn btn-primary', type: 'submit' }, 'Catat'))),
      table('Timeline aktivitas', ['Jenis', 'Subjek', 'Waktu'], activities.map((x) => [x.kind, x.subject, x.created_at])),
    ] }), { title: team.name });
  }, { middleware: [requireUser, requireTeamMember] });
  router.post('/teams/:teamId/companies', async (ctx) => {
    const teamId = idOf(ctx.param('teamId')), data = await ctx.input() as Record<string, unknown>, name = str(data, 'name'), website = str(data, 'website'), industry = str(data, 'industry');
    if (name.length < 2 || name.length > 120 || website.length > 200 || industry.length > 80) { ctx.session!.flash('error', 'Data perusahaan tidak valid.'); return ctx.redirect('/teams/' + teamId); }
    await ctx.container.resolve<Connection>(TOKEN.Database).table('companies').insert({ team_id: teamId, name, website: website || null, industry: industry || null, created_at: new Date().toISOString() });
    ctx.session!.flash('status', 'Perusahaan ditambahkan.'); return ctx.redirect('/teams/' + teamId);
  }, { middleware: [requireUser, requireTeamMember] });
  router.post('/teams/:teamId/contacts', async (ctx) => {
    const teamId = idOf(ctx.param('teamId')), data = await ctx.input() as Record<string, unknown>, name = str(data, 'name'), email = str(data, 'email').toLowerCase(), phone = str(data, 'phone'), title = str(data, 'title'), companyRaw = str(data, 'company_id'), companyId = companyRaw ? idOf(companyRaw) : null, db = ctx.container.resolve<Connection>(TOKEN.Database);
    if (name.length < 2 || name.length > 120 || (email && !emailOk(email)) || phone.length > 40 || title.length > 100 || (companyRaw && !companyId)) { ctx.session!.flash('error', 'Data kontak tidak valid.'); return ctx.redirect('/teams/' + teamId); }
    if (companyId && !(await db.table<Company>('companies').where('id', companyId).where('team_id', teamId).first())) { ctx.session!.flash('error', 'Perusahaan tidak ditemukan di workspace ini.'); return ctx.redirect('/teams/' + teamId); }
    await db.table('contacts').insert({ team_id: teamId, company_id: companyId, name, email: email || null, phone: phone || null, title: title || null, created_at: new Date().toISOString() });
    ctx.session!.flash('status', 'Kontak ditambahkan.'); return ctx.redirect('/teams/' + teamId);
  }, { middleware: [requireUser, requireTeamMember] });
  router.post('/teams/:teamId/deals', async (ctx) => {
    const teamId = idOf(ctx.param('teamId')), data = await ctx.input() as Record<string, unknown>, title = str(data, 'title'), currency = str(data, 'currency'), stage = str(data, 'stage'), amount = Number(data.amount), contactRaw = str(data, 'contact_id'), contactId = contactRaw ? idOf(contactRaw) : null, db = ctx.container.resolve<Connection>(TOKEN.Database);
    if (title.length < 2 || title.length > 140 || !Number.isSafeInteger(amount) || amount < 0 || amount > 9000000000000 || !['IDR', 'USD'].includes(currency) || !inList(stage, STAGES) || (contactRaw && !contactId)) { ctx.session!.flash('error', 'Data peluang tidak valid.'); return ctx.redirect('/teams/' + teamId); }
    if (contactId && !(await db.table<Contact>('contacts').where('id', contactId).where('team_id', teamId).first())) { ctx.session!.flash('error', 'Kontak tidak ditemukan di workspace ini.'); return ctx.redirect('/teams/' + teamId); }
    const now = new Date().toISOString(), rows = await db.table<Deal>('deals').insert({ team_id: teamId, contact_id: contactId, title, amount_minor: amount, currency, stage, created_at: now, updated_at: now });
    if (rows[0]) await db.table('deal_stage_history').insert({ team_id: teamId, deal_id: rows[0].id, from_stage: null, to_stage: stage, changed_by: (await auth(ctx).user())!.id, created_at: now });
    ctx.session!.flash('status', 'Peluang ditambahkan.'); return ctx.redirect('/teams/' + teamId);
  }, { middleware: [requireUser, requireTeamMember] });
  router.post('/teams/:teamId/deals/stage', async (ctx) => {
    const teamId = idOf(ctx.param('teamId')), data = await ctx.input() as Record<string, unknown>, dealId = idOf(str(data, 'deal_id')), stage = str(data, 'stage'), db = ctx.container.resolve<Connection>(TOKEN.Database);
    if (!dealId || !inList(stage, STAGES)) { ctx.session!.flash('error', 'Tahap deal tidak valid.'); return ctx.redirect('/teams/' + teamId); }
    const deal = await db.table<Deal>('deals').where('id', dealId).where('team_id', teamId).first();
    if (!deal) { ctx.session!.flash('error', 'Deal tidak ditemukan di workspace ini.'); return ctx.redirect('/teams/' + teamId); }
    const now = new Date().toISOString();
    await db.transaction(async (tx) => { await tx.table('deals').where('id', dealId).where('team_id', teamId).update({ stage, updated_at: now }); await tx.table('deal_stage_history').insert({ team_id: teamId, deal_id: dealId, from_stage: deal.stage, to_stage: stage, changed_by: (await auth(ctx).user())!.id, created_at: now }); });
    ctx.session!.flash('status', 'Tahap deal diperbarui.'); return ctx.redirect('/teams/' + teamId);
  }, { middleware: [requireUser, requireTeamMember] });
  router.post('/teams/:teamId/activities', async (ctx) => {
    const teamId = idOf(ctx.param('teamId')), data = await ctx.input() as Record<string, unknown>, kind = str(data, 'kind'), subject = str(data, 'subject'), contactRaw = str(data, 'contact_id'), dealRaw = str(data, 'deal_id'), contactId = contactRaw ? idOf(contactRaw) : null, dealId = dealRaw ? idOf(dealRaw) : null, db = ctx.container.resolve<Connection>(TOKEN.Database);
    if (!inList(kind, KINDS) || subject.length < 2 || subject.length > 160 || (contactRaw && !contactId) || (dealRaw && !dealId) || (!contactId && !dealId)) { ctx.session!.flash('error', 'Aktivitas harus terkait kontak atau deal.'); return ctx.redirect('/teams/' + teamId); }
    if (contactId && !(await db.table<Contact>('contacts').where('id', contactId).where('team_id', teamId).first())) { ctx.session!.flash('error', 'Kontak aktivitas tidak ditemukan.'); return ctx.redirect('/teams/' + teamId); }
    if (dealId && !(await db.table<Deal>('deals').where('id', dealId).where('team_id', teamId).first())) { ctx.session!.flash('error', 'Deal aktivitas tidak ditemukan.'); return ctx.redirect('/teams/' + teamId); }
    await db.table('activities').insert({ team_id: teamId, contact_id: contactId, deal_id: dealId, kind, subject, notes: null, created_by: (await auth(ctx).user())!.id, created_at: new Date().toISOString() });
    ctx.session!.flash('status', 'Aktivitas dicatat.'); return ctx.redirect('/teams/' + teamId);
  }, { middleware: [requireUser, requireTeamMember] });
}
