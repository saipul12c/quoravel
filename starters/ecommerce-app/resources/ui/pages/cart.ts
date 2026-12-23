import type { Child } from '@quoravel/ui';
import { h } from '@quoravel/ui';
import { layout } from '../layouts/base';
import { formatPrice } from '../../../app/Support/app';

export interface CartProps {
  lines: Array<{ product: { id: number; name: string; price: number }; quantity: number; subtotal: number }>;
  total: number;
  user: { name: string; role?: string } | null;
  cartCount: number;
  csrfToken: string;
  status: string | null;
  error: string | null;
}

export function CartPage(props: CartProps): Child {
  return layout({
    title: 'Keranjang',
    csrfToken: props.csrfToken,
    user: props.user,
    cartCount: props.cartCount,
    status: props.status,
    error: props.error,
    children: h(
      'section',
      { class: 'card' },
      h('h1', {}, 'Keranjang'),
      props.lines.length === 0
        ? h('p', { class: 'muted' }, 'Keranjang masih kosong. ', h('a', { href: '/' }, 'Belanja dulu'))
        : [
            h(
              'table',
              { class: 'table' },
              h('thead', {}, h('tr', {}, h('th', {}, 'Produk'), h('th', {}, 'Harga'), h('th', {}, 'Qty'), h('th', {}, 'Subtotal'), h('th', {}, ''))),
              h(
                'tbody',
                {},
                props.lines.map((line) =>
                  h(
                    'tr',
                    {},
                    h('td', {}, line.product.name),
                    h('td', {}, formatPrice(line.product.price)),
                    h('td', {}, String(line.quantity)),
                    h('td', {}, formatPrice(line.subtotal)),
                    h(
                      'td',
                      {},
                      h(
                        'form',
                        { method: 'post', action: `/cart/${line.product.id}/remove`, class: 'inline-form' },
                        h('input', { type: 'hidden', name: '_token', value: props.csrfToken }),
                        h('button', { class: 'btn btn-danger btn-sm', type: 'submit' }, 'Hapus'),
                      ),
                    ),
                  ),
                ),
              ),
            ),
            h('p', { class: 'total' }, `Total: ${formatPrice(props.total)}`),
            h(
              'form',
              { method: 'post', action: '/checkout' },
              h('input', { type: 'hidden', name: '_token', value: props.csrfToken }),
              h('button', { class: 'btn btn-primary', type: 'submit' }, props.user ? 'Checkout' : 'Checkout (perlu login)'),
            ),
          ],
    ),
  });
}
