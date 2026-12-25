import type { Child } from '@quoravel/ui';
import { h } from '@quoravel/ui';
import { layout } from '../layouts/base';
import { formatPrice } from '../../../app/Support/app';

export interface AdminOrdersProps {
  user: { name: string; role?: string };
  orders: Array<{ id: number; user_id: number; status: string; total: number; created_at: string }>;
  buyers: Record<number, string>;
  orderValue: number;
  cartCount: number;
  csrfToken: string;
}

export function AdminOrdersPage(props: AdminOrdersProps): Child {
  return layout({
    title: 'Pesanan Masuk',
    csrfToken: props.csrfToken,
    user: props.user,
    cartCount: props.cartCount,
    children: [
      h('h1', {}, 'Pesanan masuk'),
      h('p', { class: 'total' }, `Total nilai pesanan: ${formatPrice(props.orderValue)}`),
      h(
        'section',
        { class: 'card' },
        h(
          'div',
          { class: 'table-wrap', role: 'region', 'aria-label': 'Daftar pesanan', tabindex: 0 },
          h(
            'table',
            { class: 'table' },
          h('thead', {}, h('tr', {}, h('th', {}, '#'), h('th', {}, 'Pembeli'), h('th', {}, 'Status'), h('th', {}, 'Total'), h('th', {}, 'Tanggal'))),
          h(
            'tbody',
            {},
            props.orders.map((order) =>
              h(
                'tr',
                {},
                h('td', {}, String(order.id)),
                h('td', {}, props.buyers[order.user_id] ?? `user #${order.user_id}`),
                h('td', {}, h('span', { class: 'badge badge-status' }, order.status)),
                h('td', {}, formatPrice(order.total)),
                h('td', {}, order.created_at.slice(0, 10)),
              ),
            ),
          ),
          ),
        ),
      ),
    ],
  });
}
