import { getApplicationEnvironment } from '@quoravel/core';
import type { MigrationContext } from '@quoravel/orm';
import { PasswordHasher } from '@quoravel/security';

export async function up({ connection }: MigrationContext): Promise<void> {
  const id = connection.driver.dialect === 'postgres' ? 'serial primary key' : 'integer primary key autoincrement';
  await connection.statement(`create table if not exists "users" ("id" ${id}, "name" text not null, "email" text not null unique, "password" text not null, "role" text not null default 'member', "created_at" text not null)`);
  await connection.statement(`create table if not exists "teams" ("id" ${id}, "name" text not null, "slug" text not null unique, "owner_id" integer not null, "created_at" text not null)`);
  await connection.statement('create table if not exists "team_members" ("team_id" integer not null, "user_id" integer not null, "role" text not null default \'member\', "joined_at" text not null, primary key ("team_id", "user_id"))');
  await connection.statement(`create table if not exists "companies" ("id" ${id}, "team_id" integer not null, "name" text not null, "website" text, "industry" text, "created_at" text not null)`);
  await connection.statement(`create table if not exists "contacts" ("id" ${id}, "team_id" integer not null, "company_id" integer, "name" text not null, "email" text, "phone" text, "title" text, "created_at" text not null)`);
  await connection.statement(`create table if not exists "deals" ("id" ${id}, "team_id" integer not null, "contact_id" integer, "title" text not null, "amount_minor" integer not null, "currency" text not null, "stage" text not null, "created_at" text not null, "updated_at" text not null)`);
  await connection.statement(`create table if not exists "deal_stage_history" ("id" ${id}, "team_id" integer not null, "deal_id" integer not null, "from_stage" text, "to_stage" text not null, "changed_by" integer not null, "created_at" text not null)`);
  await connection.statement(`create table if not exists "activities" ("id" ${id}, "team_id" integer not null, "contact_id" integer, "deal_id" integer, "kind" text not null, "subject" text not null, "notes" text, "created_by" integer not null, "created_at" text not null)`);
  await connection.statement('create table if not exists "sessions" ("id" text primary key, "payload" text not null, "expires_at" bigint not null)');
  const hasher = new PasswordHasher({ warnOnFallback: getApplicationEnvironment() === 'production' });
  const now = new Date().toISOString();
  if (getApplicationEnvironment() !== 'production') {
    const owner = (await connection.table('users').insert({ name: 'CRM Owner Demo', email: 'owner@quoravel.dev', password: await hasher.hash('password'), role: 'member', created_at: now }))[0] as { id: number } | undefined;
    const other = (await connection.table('users').insert({ name: 'Other Workspace Owner', email: 'other@quoravel.dev', password: await hasher.hash('password'), role: 'member', created_at: now }))[0] as { id: number } | undefined;
    if (!owner || !other) throw new Error('Gagal membuat akun demo CRM.');
    const team = (await connection.table('teams').insert({ name: 'Acme CRM', slug: 'acme-crm', owner_id: owner.id, created_at: now }))[0] as { id: number } | undefined;
    const otherTeam = (await connection.table('teams').insert({ name: 'Other Workspace', slug: 'other-workspace', owner_id: other.id, created_at: now }))[0] as { id: number } | undefined;
    if (!team || !otherTeam) throw new Error('Gagal membuat workspace demo CRM.');
    await connection.table('team_members').insert([{ team_id: team.id, user_id: owner.id, role: 'owner', joined_at: now }, { team_id: otherTeam.id, user_id: other.id, role: 'owner', joined_at: now }]);
    const company = (await connection.table('companies').insert({ team_id: team.id, name: 'Acme Corporation', website: 'https://example.test', industry: 'Technology', created_at: now }))[0] as { id: number } | undefined;
    if (!company) throw new Error('Gagal membuat perusahaan demo CRM.');
    const contact = (await connection.table('contacts').insert({ team_id: team.id, company_id: company.id, name: 'Ayu Pratama', email: 'ayu@example.test', phone: '+628123456789', title: 'Operations Lead', created_at: now }))[0] as { id: number } | undefined;
    if (!contact) throw new Error('Gagal membuat kontak demo CRM.');
    const deal = (await connection.table('deals').insert({ team_id: team.id, contact_id: contact.id, title: 'CRM rollout', amount_minor: 125000000, currency: 'IDR', stage: 'qualified', created_at: now, updated_at: now }))[0] as { id: number } | undefined;
    if (deal) await connection.table('deal_stage_history').insert({ team_id: team.id, deal_id: deal.id, from_stage: null, to_stage: 'qualified', changed_by: owner.id, created_at: now });
  } else {
    const email = process.env.BOOTSTRAP_ADMIN_EMAIL?.trim().toLowerCase(), password = process.env.BOOTSTRAP_ADMIN_PASSWORD;
    if (!email || !password || password.length < 12 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('BOOTSTRAP_ADMIN_EMAIL dan BOOTSTRAP_ADMIN_PASSWORD (min. 12 karakter) wajib diisi untuk migrasi production.');
    const user = (await connection.table('users').insert({ name: process.env.BOOTSTRAP_ADMIN_NAME?.trim() || 'CRM Administrator', email, password: await hasher.hash(password), role: 'admin', created_at: now }))[0] as { id: number } | undefined;
    if (!user) throw new Error('Gagal membuat administrator CRM.');
    const team = (await connection.table('teams').insert({ name: process.env.BOOTSTRAP_TEAM_NAME?.trim() || 'My CRM Workspace', slug: 'crm-' + user.id, owner_id: user.id, created_at: now }))[0] as { id: number } | undefined;
    if (!team) throw new Error('Gagal membuat workspace production CRM.');
    await connection.table('team_members').insert({ team_id: team.id, user_id: user.id, role: 'owner', joined_at: now });
  }
}
export async function down({ connection }: MigrationContext): Promise<void> {
  for (const table of ['sessions', 'activities', 'deal_stage_history', 'deals', 'contacts', 'companies', 'team_members', 'teams', 'users']) await connection.statement('drop table if exists "' + table + '"');
}
