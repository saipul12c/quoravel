import { randomBytes } from 'node:crypto';

import type { HttpContextContract } from '@quoravel/contracts';
import type { Application } from '@quoravel/core';
import type { Router } from '@quoravel/http';
import { TOKEN } from '@quoravel/contracts';
import type { Connection } from '@quoravel/orm';
import { rateLimit } from '@quoravel/security';

import {
  auth,
  cartCount,
  csrf,
  hasher,
  readCart,
  renderPage,
  requireAdmin,
  requireUser,
} from '../app/Support/app';
import type { ProductRow, UserRow } from '../app/Support/app';
import { securityConfig } from '../config';
import { StorefrontPage } from '../resources/ui/pages/storefront';
import { ProductPage } from '../resources/ui/pages/product';
import { CartPage } from '../resources/ui/pages/cart';
import { LoginPage } from '../resources/ui/pages/login';
import { OrdersPage } from '../resources/ui/pages/orders';
import { AdminOrdersPage } from '../resources/ui/pages/admin-orders';

export interface OrderRow {
  id: number;
  user_id: number;
  status: string;
  total: number;
  created_at: string;
}

class CheckoutRejectedError extends Error {}

export interface OrderItemRow {
  id: number;
  order_id: number;
  product_id: number;
  name: string;
  price: number;
  quantity: number;
}

let dummyPasswordHash: Promise<string> | undefined;

function getDummyPasswordHash(): Promise<string> {
  dummyPasswordHash ??= hasher.hash(randomBytes(32).toString('hex'));
  return dummyPasswordHash;
}

function readCartMap(ctx: HttpContextContract): Record<string, number> {
  return ctx.session!.get<Record<string, number>>('cart') ?? {};
}

function readString(input: Record<string, unknown>, key: string): string {
  const value = input[key];
  return typeof value === 'string' ? value.trim() : '';
}

export function registerWebRoutes(router: Router, _app: Application): void {
  router.get('/', async (ctx) => {
    const db = ctx.container.resolve<Connection>(TOKEN.Database);
    const products = await db.table<ProductRow>('products').orderBy('id', 'asc').get();

    return renderPage(
      ctx,
      StorefrontPage({
        products,
        user: await auth(ctx).user(),
        cartCount: cartCount(ctx),
        csrfToken: csrf.token(ctx.session!),
      }),
      { title: 'Quoravel Store' },
    );
  });

  router.get('/products/:id', async (ctx) => {
    const db = ctx.container.resolve<Connection>(TOKEN.Database);
    const product = await db.table<ProductRow>('products').where('id', Number(ctx.param('id'))).first();
    if (!product) return ctx.text('Produk tidak ditemukan.', { status: 404 });

    return renderPage(
      ctx,
      ProductPage({
        product,
        user: await auth(ctx).user(),
        cartCount: cartCount(ctx),
        csrfToken: csrf.token(ctx.session!),
      }),
      { title: product.name },
    );
  });

  router.post('/cart', async (ctx) => {
    const db = ctx.container.resolve<Connection>(TOKEN.Database);
    const input = (await ctx.input()) as Record<string, unknown>;
    const productId = Number(input.product_id);
    const requestedQuantity = input.quantity === undefined ? 1 : Number(input.quantity);
    if (!Number.isSafeInteger(requestedQuantity) || requestedQuantity < 1) {
      ctx.session!.flash('error', 'Jumlah produk harus berupa bilangan bulat positif.');
      return ctx.redirect('/cart');
    }
    const quantity = Math.min(10, requestedQuantity);

    const product = await db.table<ProductRow>('products').where('id', productId).first();
    if (!product) {
      ctx.session!.flash('error', 'Produk tidak ditemukan.');
      return ctx.redirect('/');
    }

    const cart = readCartMap(ctx);
    const key = String(productId);
    cart[key] = Math.min(product.stock, (cart[key] ?? 0) + quantity);
    ctx.session!.set('cart', cart);
    ctx.session!.flash('status', `${product.name} ditambahkan ke keranjang.`);
    return ctx.redirect(`/products/${productId}`);
  });

  router.post('/cart/:id/remove', async (ctx) => {
    const cart = readCartMap(ctx);
    delete cart[ctx.param('id') ?? ''];
    ctx.session!.set('cart', cart);
    return ctx.redirect('/cart');
  });

  router.get('/cart', async (ctx) => {
    const db = ctx.container.resolve<Connection>(TOKEN.Database);
    const lines = await readCart(ctx, db);
    const total = lines.reduce((sum, line) => sum + line.subtotal, 0);

    return renderPage(
      ctx,
      CartPage({
        lines,
        total,
        user: await auth(ctx).user(),
        cartCount: cartCount(ctx),
        csrfToken: csrf.token(ctx.session!),
        status: ctx.session!.flashed<string>('status') ?? null,
        error: ctx.session!.flashed<string>('error') ?? null,
      }),
      { title: 'Keranjang' },
    );
  });

  router.post('/checkout', async (ctx) => {
    const user = await auth(ctx).user();
    if (!user) return ctx.redirect('/login');

    const db = ctx.container.resolve<Connection>(TOKEN.Database);
    const lines = await readCart(ctx, db);

    if (lines.length === 0) {
      ctx.session!.flash('error', 'Keranjang masih kosong.');
      return ctx.redirect('/cart');
    }

    const total = lines.reduce((sum, line) => sum + line.subtotal, 0);

    // Order, item, dan stok harus berhasil bersama atau tidak sama sekali.
    const order = await db
      .transaction(async (tx) => {
        const placeholder = (index: number): string =>
          tx.driver.dialect === 'postgres' ? `$${index}` : '?';

        for (const line of lines) {
          // Update atomik: hanya berhasil bila stok masih mencukupi.
          const affected = await tx.statement(
            `update "products" set "stock" = "stock" - ${placeholder(1)} where "id" = ${placeholder(2)} and "stock" >= ${placeholder(3)}`,
            [line.quantity, line.product.id, line.quantity],
          );

          if (affected === 0) {
            throw new CheckoutRejectedError(`Stok "${line.product.name}" tidak mencukupi.`);
          }
        }

        const created = await tx.table<OrderRow>('orders').insert({
          user_id: user.id,
          status: 'pending',
          total,
          created_at: new Date().toISOString(),
        });
        const saved = created[0]!;

        for (const line of lines) {
          await tx.table('order_items').insert({
            order_id: saved.id,
            product_id: line.product.id,
            name: line.product.name,
            price: line.product.price,
            quantity: line.quantity,
          });
        }

        return saved;
      })
      .catch((error: unknown) => {
        // Jangan tampilkan detail driver/SQL kepada pengguna; hanya pesan bisnis terkontrol.
        const message = error instanceof CheckoutRejectedError
          ? error.message
          : 'Checkout gagal karena gangguan internal. Silakan coba kembali.';
        ctx.session!.flash('error', message);
        return null;
      });

    if (!order) return ctx.redirect('/cart');

    ctx.session!.forget('cart');
    ctx.session!.flash('status', `Pesanan #${order.id} dibuat.`);
    return ctx.redirect('/orders');
  });

  router.get(
    '/orders',
    async (ctx) => {
      const user = (await auth(ctx).user())!;
      const db = ctx.container.resolve<Connection>(TOKEN.Database);
      const orders = await db.table<OrderRow>('orders').where('user_id', user.id).orderBy('id', 'desc').get();

      const detailed: Array<{ order: OrderRow; items: OrderItemRow[] }> = [];
      for (const order of orders) {
        detailed.push({
          order,
          items: await db.table<OrderItemRow>('order_items').where('order_id', order.id).get(),
        });
      }

      return renderPage(
        ctx,
        OrdersPage({
          user,
          orders: detailed,
          cartCount: cartCount(ctx),
          csrfToken: csrf.token(ctx.session!),
          status: ctx.session!.flashed<string>('status') ?? null,
          error: ctx.session!.flashed<string>('error') ?? null,
        }),
        { title: 'Pesanan Saya' },
      );
    },
    { middleware: [requireUser] },
  );

  router.get(
    '/admin/orders',
    async (ctx) => {
      const user = (await auth(ctx).user())!;
      const db = ctx.container.resolve<Connection>(TOKEN.Database);
      const orders = await db.table<OrderRow>('orders').orderBy('id', 'desc').get();
      const orderValue = orders.reduce((sum, order) => sum + order.total, 0);

      const buyers: Record<number, string> = {};
      for (const order of orders) {
        const buyer = await db.table<UserRow>('users').where('id', order.user_id).first();
        if (buyer) buyers[order.user_id] = buyer.name;
      }

      return renderPage(
        ctx,
        AdminOrdersPage({
          user,
          orders,
          buyers,
          orderValue,
          cartCount: cartCount(ctx),
          csrfToken: csrf.token(ctx.session!),
        }),
        { title: 'Pesanan Masuk' },
      );
    },
    { middleware: [requireUser, requireAdmin] },
  );

  router.get('/login', async (ctx) => {
    if (await auth(ctx).user()) return ctx.redirect('/');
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
      return ctx.redirect('/');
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
}
