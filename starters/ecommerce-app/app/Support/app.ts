import type { Child } from '@quoravel/ui';
import type { HttpContextContract, Middleware } from '@quoravel/contracts';
import { TOKEN } from '@quoravel/contracts';
import { SecurityException, UnauthorizedError } from '@quoravel/core';
import type { Connection } from '@quoravel/orm';
import { AuthManager, CsrfManager, PasswordHasher } from '@quoravel/security';
import { renderDocument, renderToString } from '@quoravel/ui';

export interface UserRow {
  id: number;
  name: string;
  email: string;
  password: string;
  role: string;
  created_at: string;
}

export interface ProductRow {
  id: number;
  name: string;
  slug: string;
  description: string;
  price: number;
  stock: number;
  created_at: string;
}

export interface CartLine {
  product: ProductRow;
  quantity: number;
  subtotal: number;
}

export const csrf = new CsrfManager();
export const hasher = new PasswordHasher();

export function formatPrice(value: number): string {
  return `Rp${value.toLocaleString('id-ID')}`;
}

export function auth(ctx: HttpContextContract): AuthManager<UserRow> {
  if (!ctx.session) throw new Error('Session belum aktif: pasang sessionMiddleware.');
  const db = ctx.container.resolve<Connection>(TOKEN.Database);

  return new AuthManager<UserRow>(ctx.session, {
    findById: async (id) => (await db.table<UserRow>('users').where('id', id).first()) ?? null,
  });
}

export const requireUser: Middleware = async (ctx, next) => {
  if (!ctx.session || !(await auth(ctx).user())) {
    if (ctx.request.method === 'GET' || ctx.request.method === 'HEAD') {
      return ctx.redirect('/login');
    }
    throw new UnauthorizedError();
  }
  return next();
};

export const requireAdmin: Middleware = async (ctx, next) => {
  const user = await auth(ctx).user();
  if (!user || user.role !== 'admin') {
    if (ctx.request.method === 'GET' || ctx.request.method === 'HEAD') return ctx.redirect('/');
    throw new SecurityException('FORBIDDEN', 'Butuh akses administrator.');
  }
  return next();
};

/** Reads the cart stored in the session and joins it with products. */
export async function readCart(ctx: HttpContextContract, db: Connection): Promise<CartLine[]> {
  const cart = ctx.session!.get<Record<string, number>>('cart') ?? {};
  const lines: CartLine[] = [];

  for (const [id, quantity] of Object.entries(cart)) {
    if (!Number.isInteger(quantity) || quantity <= 0) continue;
    const product = await db.table<ProductRow>('products').where('id', Number(id)).first();
    if (product) lines.push({ product, quantity, subtotal: product.price * quantity });
  }

  return lines;
}

export function cartCount(ctx: HttpContextContract): number {
  const cart = ctx.session!.get<Record<string, number>>('cart') ?? {};
  return Object.values(cart).reduce((total, quantity) => total + quantity, 0);
}

export interface PageOptions {
  title: string;
  state?: Record<string, unknown>;
  status?: number;
}

export function renderPage(ctx: HttpContextContract, view: Child, options: PageOptions): Response {
  if (!ctx.session) throw new Error('Session belum aktif: pasang sessionMiddleware.');

  const body = renderToString(view);
  const state = { csrfToken: csrf.token(ctx.session), ...(options.state ?? {}) };

  const html = renderDocument({
    title: options.title,
    body,
    state,
    head: '<link rel="stylesheet" href="/assets/app.css">',
  });

  return ctx.html(html, options.status ? { status: options.status } : {});
}
