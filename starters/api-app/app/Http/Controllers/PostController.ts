import type { HttpContextContract } from '@quoravel/contracts';
import { created, noContent, notFound, ok, paginate, validationFailed } from '@quoravel/api';
import { boolean, object, string } from '@quoravel/validation';
import { PostRepository } from '../../Models/Post';

export const postInput = object({
  title: string({ min: 1, max: 200, trim: true }),
  body: string({ max: 10_000, trim: true }).default(''),
  published: boolean({ coerce: true }).default(true),
});

function pageParam(value: string | undefined, fallback: number, max: number): number {
  const parsed = Number(value ?? fallback);
  if (!Number.isFinite(parsed) || parsed < 1) return 1;
  return Math.min(max, Math.trunc(parsed));
}

export async function index(ctx: HttpContextContract): Promise<Response> {
  const page = pageParam(ctx.query.page, 1, 10_000);
  const perPage = pageParam(ctx.query.per_page, 10, 100);

  const repository = ctx.container.resolve(PostRepository);
  const [items, total] = await Promise.all([repository.page(page, perPage), repository.count()]);

  return ok(paginate(items, { page, perPage, total }));
}

export async function show(ctx: HttpContextContract): Promise<Response> {
  const post = await ctx.container.resolve(PostRepository).find(Number(ctx.param('id')));
  if (!post) return notFound('Post tidak ditemukan.');
  return ok(post);
}

export async function store(ctx: HttpContextContract): Promise<Response> {
  const parsed = postInput.validate(await ctx.input());
  if (!parsed.ok) return validationFailed(parsed.fields);

  const post = await ctx.container.resolve(PostRepository).create(parsed.value);
  return created(post);
}

export async function update(ctx: HttpContextContract): Promise<Response> {
  const parsed = postInput.validate(await ctx.input());
  if (!parsed.ok) return validationFailed(parsed.fields);

  const post = await ctx
    .container.resolve(PostRepository)
    .update(Number(ctx.param('id')), parsed.value);
  if (!post) return notFound('Post tidak ditemukan.');
  return ok(post);
}

export async function destroy(ctx: HttpContextContract): Promise<Response> {
  const removed = await ctx.container.resolve(PostRepository).remove(Number(ctx.param('id')));
  if (removed === 0) return notFound('Post tidak ditemukan.');
  return noContent();
}
