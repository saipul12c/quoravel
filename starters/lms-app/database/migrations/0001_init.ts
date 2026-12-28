import { getApplicationEnvironment } from '@quoravel/core';
import type { MigrationContext } from '@quoravel/orm';
import { PasswordHasher } from '@quoravel/security';

export async function up({ connection }: MigrationContext): Promise<void> {
  const id = connection.driver.dialect === 'postgres' ? 'serial primary key' : 'integer primary key autoincrement';
  await connection.statement(`create table if not exists "users" ("id" ${id}, "name" text not null, "email" text not null unique, "password" text not null, "role" text not null default 'learner', "created_at" text not null)`);
  await connection.statement(`create table if not exists "courses" ("id" ${id}, "instructor_id" integer not null, "title" text not null, "slug" text not null unique, "summary" text not null, "published" integer not null default 0, "created_at" text not null)`);
  await connection.statement(`create table if not exists "lessons" ("id" ${id}, "course_id" integer not null, "title" text not null, "body" text not null, "position" integer not null, "published" integer not null default 1, unique("course_id","position"))`);
  await connection.statement(`create table if not exists "enrollments" ("id" ${id}, "course_id" integer not null, "learner_id" integer not null, "created_at" text not null, unique("course_id","learner_id"))`);
  await connection.statement(`create table if not exists "lesson_progress" ("id" ${id}, "lesson_id" integer not null, "learner_id" integer not null, "completed_at" text not null, unique("lesson_id","learner_id"))`);
  await connection.statement('create table if not exists "sessions" ("id" text primary key, "payload" text not null, "expires_at" bigint not null)');
  await connection.statement('create index if not exists "courses_published_created_at_idx" on "courses" ("published","created_at")');
  await connection.statement('create index if not exists "lessons_course_published_position_idx" on "lessons" ("course_id","published","position")');
  await connection.statement('create index if not exists "enrollments_learner_idx" on "enrollments" ("learner_id")');
  await connection.statement('create index if not exists "lesson_progress_learner_idx" on "lesson_progress" ("learner_id")');
  if (getApplicationEnvironment() !== 'production') {
    const hasher = new PasswordHasher({ warnOnFallback: false });
    const now = new Date().toISOString();
    await connection.table('users').insert([
      {name:'Academy Admin',email:'admin@quoravel.dev',password:await hasher.hash('password'),role:'admin',created_at:now},
      {name:'Instructor Demo',email:'instructor@quoravel.dev',password:await hasher.hash('password'),role:'instructor',created_at:now},
      {name:'Learner Demo',email:'learner@quoravel.dev',password:await hasher.hash('password'),role:'learner',created_at:now},
    ]);
    await connection.table('courses').insert({instructor_id:2,title:'Membangun Aplikasi dengan Quoravel',slug:'membangun-aplikasi-quoravel',summary:'Kursus contoh untuk menguji alur belajar dari enrollment hingga progres materi.',published:1,created_at:now});
    await connection.table('lessons').insert([
      {course_id:1,title:'Pengenalan',body:'Selamat datang. Materi hanya dapat dibuka setelah learner terdaftar.',position:1,published:1},
      {course_id:1,title:'Membuat proyek pertama',body:'Gunakan CLI Quoravel untuk memulai proyek.',position:2,published:1},
    ]);
  } else {
    const email=process.env.BOOTSTRAP_ADMIN_EMAIL?.trim();
    const password=process.env.BOOTSTRAP_ADMIN_PASSWORD;
    if(!email || !password || password.length<12 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      throw new Error('BOOTSTRAP_ADMIN_EMAIL dan BOOTSTRAP_ADMIN_PASSWORD (min. 12 karakter) wajib diisi untuk migrasi production.');
    }
    const hasher=new PasswordHasher({warnOnFallback:true});
    await connection.table('users').insert({name:process.env.BOOTSTRAP_ADMIN_NAME?.trim()||'Administrator',email,password:await hasher.hash(password),role:'admin',created_at:new Date().toISOString()});
  }
}
export async function down({connection}:MigrationContext):Promise<void>{
  await connection.statement('drop table if exists "sessions"');
  await connection.statement('drop table if exists "lesson_progress"');
  await connection.statement('drop table if exists "enrollments"');
  await connection.statement('drop table if exists "lessons"');
  await connection.statement('drop table if exists "courses"');
  await connection.statement('drop table if exists "users"');
}
