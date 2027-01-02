import { randomBytes } from 'node:crypto';
import type { Application } from '@quoravel/core';
import type { Router } from '@quoravel/http';
import { TOKEN } from '@quoravel/contracts';
import type { Connection } from '@quoravel/orm';
import { PasswordHasher, rateLimit } from '@quoravel/security';
import { h } from '@quoravel/ui';
import { auth, csrf, requireUser, renderPage, slugify } from '../app/Support/app';
import type { UserRow } from '../app/Support/app';
import { securityConfig } from '../config';
import { layout } from '../resources/ui/layouts/base';

interface CourseRow { id:number; instructor_id:number; title:string; slug:string; summary:string; published:number; created_at:string; }
interface LessonRow { id:number; course_id:number; title:string; body:string; position:number; published:number; }
interface EnrollmentRow { id:number; course_id:number; learner_id:number; created_at:string; }
interface ProgressRow { id:number; lesson_id:number; learner_id:number; completed_at:string; }
const hasher = new PasswordHasher();
let dummyHash: Promise<string> | undefined;
function inputString(input: Record<string, unknown>, key: string): string { return typeof input[key] === 'string' ? String(input[key]).trim() : ''; }
function isInstructor(user: UserRow): boolean { return user.role === 'admin' || user.role === 'instructor'; }
function canManage(user: UserRow, course: CourseRow): boolean { return user.role === 'admin' || course.instructor_id === user.id; }
function page(ctx: Parameters<typeof renderPage>[0], title: string, user: UserRow | null, children: Parameters<typeof layout>[0]['children'], status?: number) {
  return renderPage(ctx, layout({ title, csrfToken: ctx.session ? csrf.token(ctx.session) : '', user, children }), { title, ...(status ? {status} : {}) });
}
function formToken(ctx: Parameters<typeof renderPage>[0]) { return h('input', { type:'hidden', name:'_token', value:csrf.token(ctx.session!) }); }
function loginForm(ctx: Parameters<typeof renderPage>[0], email = '', error = '') {
  return page(ctx, 'Masuk', null, h('section',{class:'card'},h('h1',{},'Masuk ke Quoravel Academy'),error ? h('p',{class:'alert alert-error'},error) : null,
    h('form',{method:'post',action:'/login'},formToken(ctx),h('label',{},'Email',h('input',{name:'email',type:'email',required:true,value:email})),
      h('label',{},'Password',h('input',{name:'password',type:'password',required:true}),h('button',{class:'btn',type:'submit'},'Masuk')))));
}
export function registerWebRoutes(router: Router, _app: Application): void {
  router.get('/', async (ctx) => {
    const db=ctx.container.resolve<Connection>(TOKEN.Database);
    const courses=await db.table<CourseRow>('courses').where('published',1).orderBy('id','desc').get();
    const user=await auth(ctx).user();
    return page(ctx,'Quoravel Academy',user,h('section',{},h('p',{class:'eyebrow'},'LEARN · BUILD · GROW'),
      h('h1',{},'Belajar dengan jalur yang jelas.'),h('p',{class:'lead'},'Temukan kursus, ikuti materi, dan pantau progres belajarmu.'),
      h('div',{class:'post-list'},courses.map(course=>h('article',{class:'card'},h('h2',{},h('a',{href:`/courses/${course.slug}`},course.title)),
        h('p',{},course.summary),h('a',{class:'btn btn-ghost',href:`/courses/${course.slug}`},'Lihat kursus')))),
      user && isInstructor(user) ? h('a',{class:'btn',href:'/instructor/courses'},'Kelola kursus') : null));
  });
  router.get('/login', async(ctx)=> loginForm(ctx));
  router.post('/login',async(ctx)=>{
    const values=(await ctx.input()) as Record<string,unknown>;
    const email=inputString(values,'email').toLowerCase();
    const password=typeof values.password==='string'?values.password:'';
    const db=ctx.container.resolve<Connection>(TOKEN.Database);
    const user=await db.table<UserRow>('users').where('email',email).first();
    dummyHash ??= hasher.hash(randomBytes(32).toString('hex'));
    const check=await hasher.verifyAndRehash(password,user?.password ?? await dummyHash);
    if(!user || !check.valid) return loginForm(ctx,email,'Email atau password tidak cocok.');
    if(check.replacement) await db.table<UserRow>('users').where('id',user.id).update({password:check.replacement});
    await auth(ctx).login(user);
    return ctx.redirect('/');
  },{middleware:[rateLimit({limit:10,trustedProxies:securityConfig.trustedProxies})]});
  router.post('/logout',async(ctx)=>{await auth(ctx).logout();return ctx.redirect('/');},{middleware:[requireUser]});

  router.get('/courses/:slug',async(ctx)=>{
    const db=ctx.container.resolve<Connection>(TOKEN.Database);
    const course=await db.table<CourseRow>('courses').where('slug',ctx.param('slug')??'').first();
    const user=await auth(ctx).user();
    if(!course || (!course.published && (!user || !canManage(user,course)))) return ctx.text('Kursus tidak ditemukan.',{status:404});
    const lessons=await db.table<LessonRow>('lessons').where('course_id',course.id).where('published',1).orderBy('position').get();
    const enrollment=user ? await db.table<EnrollmentRow>('enrollments').where('course_id',course.id).where('learner_id',user.id).first() : null;
    return page(ctx,course.title,user,h('section',{},h('p',{class:'eyebrow'},'KURSUS'),h('h1',{},course.title),h('p',{class:'lead'},course.summary),
      enrollment ? h('p',{class:'alert alert-success'},'Kamu sudah terdaftar di kursus ini.') : user ? h('form',{method:'post',action:`/courses/${course.slug}/enroll`},formToken(ctx),h('button',{class:'btn',type:'submit'},'Daftar kursus')) : h('a',{href:'/login',class:'btn'},'Masuk untuk mendaftar'),
      h('h2',{},'Materi kursus'),h('ol',{},lessons.map(lesson=>h('li',{},enrollment || (user && canManage(user,course)) ? h('a',{href:`/learn/${course.slug}/${lesson.id}`},lesson.title) : lesson.title)))));
  });

  router.post('/courses/:slug/enroll',async(ctx)=>{
    const db=ctx.container.resolve<Connection>(TOKEN.Database);
    const user=(await auth(ctx).user())!;
    const slug=ctx.param('slug')??'';
    if(!slug || slug.length>200) return ctx.text('Kursus tidak valid.',{status:400});
    const course=await db.table<CourseRow>('courses').where('slug',slug).where('published',1).first();
    if(!course) return ctx.text('Kursus tidak ditemukan.',{status:404});
    const placeholders=[db.driver.placeholder(1),db.driver.placeholder(2),db.driver.placeholder(3)].join(', ');
    await db.statement(
      `insert into "enrollments" ("course_id","learner_id","created_at") values (${placeholders}) on conflict ("course_id","learner_id") do nothing`,
      [course.id,user.id,new Date().toISOString()],
    );
    return ctx.redirect(`/courses/${course.slug}`);
  },{middleware:[requireUser]});

  router.get('/learn',async(ctx)=>{
    const user=(await auth(ctx).user())!;
    const db=ctx.container.resolve<Connection>(TOKEN.Database);
    const enrollments=await db.table<EnrollmentRow>('enrollments').where('learner_id',user.id).orderBy('id','desc').get();
    const learnerProgress=await db.table<ProgressRow>('lesson_progress').where('learner_id',user.id).get();
    const cards=[];
    for(const enrollment of enrollments){
      const course=await db.table<CourseRow>('courses').where('id',enrollment.course_id).first();
      if(!course) continue;
      const lessons=await db.table<LessonRow>('lessons').where('course_id',course.id).where('published',1).get();
      const completed=learnerProgress.filter((item)=>lessons.some((lesson)=>lesson.id===item.lesson_id)).length;
      cards.push(h('article',{class:'card'},h('h2',{},course.title),h('p',{},course.summary),
        h('p',{class:'muted'},`Progres: ${completed}/${lessons.length} materi selesai`),
        h('a',{class:'btn btn-ghost',href:`/courses/${course.slug}`},'Lanjutkan belajar')));
    }
    return page(ctx,'Pembelajaran saya',user,h('section',{},h('h1',{},'Pembelajaran saya'),
      cards.length ? h('div',{class:'post-list'},cards) : h('p',{},'Kamu belum terdaftar di kursus mana pun. Jelajahi katalog kursus untuk mulai belajar.'),
      h('a',{href:'/'},'Jelajahi kursus')));
  },{middleware:[requireUser]});

  router.get('/learn/:slug/:lessonId',async(ctx)=>{
    const db=ctx.container.resolve<Connection>(TOKEN.Database);
    const user=(await auth(ctx).user())!;
    const course=await db.table<CourseRow>('courses').where('slug',ctx.param('slug')??'').first();
    const lessonId=Number(ctx.param('lessonId'));
    if(!course || !Number.isSafeInteger(lessonId)) return ctx.text('Materi tidak ditemukan.',{status:404});
    const lesson=await db.table<LessonRow>('lessons').where('id',lessonId).where('course_id',course.id).where('published',1).first();
    if(!lesson) return ctx.text('Materi tidak ditemukan.',{status:404});
    const enrollment=await db.table<EnrollmentRow>('enrollments').where('course_id',course.id).where('learner_id',user.id).first();
    if(!enrollment && !canManage(user,course)) return ctx.text('Daftar kursus terlebih dahulu untuk membuka materi.',{status:403});
    const progress=await db.table<ProgressRow>('lesson_progress').where('lesson_id',lesson.id).where('learner_id',user.id).first();
    return page(ctx,lesson.title,user,h('article',{class:'card'},h('p',{class:'eyebrow'},course.title),h('h1',{},lesson.title),h('div',{},lesson.body),
      progress ? h('p',{class:'alert alert-success'},'Materi sudah diselesaikan.') : h('form',{method:'post',action:`/learn/${course.slug}/${lesson.id}/complete`},formToken(ctx),h('button',{class:'btn',type:'submit'},'Tandai selesai')),
      h('a',{href:`/courses/${course.slug}`},'Kembali ke kursus')));
  },{middleware:[requireUser]});

  router.post('/learn/:slug/:lessonId/complete',async(ctx)=>{
    const db=ctx.container.resolve<Connection>(TOKEN.Database);
    const user=(await auth(ctx).user())!;
    const course=await db.table<CourseRow>('courses').where('slug',ctx.param('slug')??'').first();
    const lessonId=Number(ctx.param('lessonId'));
    if(!course || !Number.isSafeInteger(lessonId)) return ctx.text('Materi tidak ditemukan.',{status:404});
    const lesson=await db.table<LessonRow>('lessons').where('id',lessonId).where('course_id',course.id).where('published',1).first();
    if(!lesson) return ctx.text('Materi tidak ditemukan.',{status:404});
    const enrollment=await db.table<EnrollmentRow>('enrollments').where('course_id',course.id).where('learner_id',user.id).first();
    if(!enrollment && !canManage(user,course)) return ctx.text('Akses ditolak.',{status:403});
    const placeholders=[db.driver.placeholder(1),db.driver.placeholder(2),db.driver.placeholder(3)].join(', ');
    await db.statement(
      `insert into "lesson_progress" ("lesson_id","learner_id","completed_at") values (${placeholders}) on conflict ("lesson_id","learner_id") do nothing`,
      [lesson.id,user.id,new Date().toISOString()],
    );
    return ctx.redirect(`/learn/${course.slug}/${lesson.id}`);
  },{middleware:[requireUser]});

  router.get('/instructor/courses',async(ctx)=>{
    const user=(await auth(ctx).user())!;
    if(!isInstructor(user)) return ctx.text('Akses instruktur diperlukan.',{status:403});
    const db=ctx.container.resolve<Connection>(TOKEN.Database);
    const query=db.table<CourseRow>('courses');
    const courses=user.role==='admin' ? await query.orderBy('id','desc').get() : await query.where('instructor_id',user.id).orderBy('id','desc').get();
    return page(ctx,'Kelola kursus',user,h('section',{},h('h1',{},'Kelola kursus'),h('form',{method:'post',action:'/instructor/courses'},formToken(ctx),
      h('label',{},'Judul kursus',h('input',{name:'title',required:true,minlength:3})),h('label',{},'Ringkasan',h('textarea',{name:'summary',required:true})),
      h('button',{class:'btn',type:'submit'},'Buat kursus')),
      h('ul',{},courses.map(course=>h('li',{},h('strong',{},course.title),` · ${course.published?'Publik':'Draft'} · `,
        h('a',{href:`/instructor/courses/${course.id}/lessons`},'Kelola materi'),
        !course.published ? h('form',{method:'post',action:`/instructor/courses/${course.id}/publish`},formToken(ctx),h('button',{type:'submit'},'Publikasikan')) : null)))));
  },{middleware:[requireUser]});

  router.post('/instructor/courses',async(ctx)=>{
    const user=(await auth(ctx).user())!;
    if(!isInstructor(user)) return ctx.text('Akses instruktur diperlukan.',{status:403});
    const values=(await ctx.input()) as Record<string,unknown>;
    const title=inputString(values,'title'), summary=inputString(values,'summary');
    if(title.length<3 || title.length>160 || !summary || summary.length>1000) return ctx.text('Judul harus 3–160 karakter dan ringkasan 1–1000 karakter.',{status:422});
    const db=ctx.container.resolve<Connection>(TOKEN.Database);
    await db.table('courses').insert({instructor_id:user.id,title,slug:slugify(title,randomBytes(3).toString('hex')),summary,published:0,created_at:new Date().toISOString()});
    return ctx.redirect('/instructor/courses');
  },{middleware:[requireUser]});

  router.get('/instructor/courses/:id/lessons',async(ctx)=>{
    const user=(await auth(ctx).user())!;
    if(!isInstructor(user)) return ctx.text('Akses instruktur diperlukan.',{status:403});
    const db=ctx.container.resolve<Connection>(TOKEN.Database);
    const id=Number(ctx.param('id'));
    const course=await db.table<CourseRow>('courses').where('id',id).first();
    if(!course || !canManage(user,course)) return ctx.text('Kursus tidak ditemukan.',{status:404});
    const lessons=await db.table<LessonRow>('lessons').where('course_id',id).orderBy('position').get();
    return page(ctx,'Materi kursus',user,h('section',{},h('h1',{},`Materi: ${course.title}`),
      h('form',{method:'post',action:`/instructor/courses/${id}/lessons`},formToken(ctx),
        h('label',{},'Judul materi',h('input',{name:'title',required:true,minlength:2})),
        h('label',{},'Isi materi',h('textarea',{name:'body',required:true,rows:8})),
        h('label',{},'Urutan',h('input',{name:'position',type:'number',min:1,value:String(lessons.length+1)})),
        h('button',{class:'btn',type:'submit'},'Tambah materi')),
      h('ol',{},lessons.map(lesson=>h('li',{},lesson.title)))));
  },{middleware:[requireUser]});

  router.post('/instructor/courses/:id/lessons',async(ctx)=>{
    const user=(await auth(ctx).user())!;
    if(!isInstructor(user)) return ctx.text('Akses instruktur diperlukan.',{status:403});
    const id=Number(ctx.param('id'));
    const db=ctx.container.resolve<Connection>(TOKEN.Database);
    const course=await db.table<CourseRow>('courses').where('id',id).first();
    if(!course || !canManage(user,course)) return ctx.text('Kursus tidak ditemukan.',{status:404});
    const values=(await ctx.input()) as Record<string,unknown>;
    const title=inputString(values,'title'), body=inputString(values,'body'), position=Number(values.position);
    if(title.length<2 || title.length>160 || !body || body.length>20000 || !Number.isSafeInteger(position) || position<1) return ctx.text('Judul materi harus 2–160 karakter, isi maksimal 20.000 karakter, dan urutan bilangan positif.',{status:422});
    await db.table('lessons').insert({course_id:id,title,body,position,published:1});
    return ctx.redirect(`/instructor/courses/${id}/lessons`);
  },{middleware:[requireUser]});

  router.post('/instructor/courses/:id/publish',async(ctx)=>{
    const user=(await auth(ctx).user())!;
    if(!isInstructor(user)) return ctx.text('Akses instruktur diperlukan.',{status:403});
    const id=Number(ctx.param('id'));
    const db=ctx.container.resolve<Connection>(TOKEN.Database);
    const course=await db.table<CourseRow>('courses').where('id',id).first();
    if(!course || !canManage(user,course)) return ctx.text('Kursus tidak ditemukan.',{status:404});
    const count=await db.table<LessonRow>('lessons').where('course_id',id).where('published',1).get();
    if(count.length===0) return ctx.text('Tambahkan minimal satu materi sebelum publikasi.',{status:422});
    await db.table('courses').where('id',id).update({published:1});
    return ctx.redirect('/instructor/courses');
  },{middleware:[requireUser]});
}
