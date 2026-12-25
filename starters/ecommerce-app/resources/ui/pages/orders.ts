import type { Child } from '@quoravel/ui';
import { h } from '@quoravel/ui';
import { layout } from '../layouts/base';
import { formatPrice } from '../../../app/Support/app';

export interface OrdersProps {
  user: { name: string; role?: string };
  orders: Array<{
    order: { id: number; status: string; total: number; created_at: string };
    items: Array<{ id: number; name: string; price: number; quantity: number }>;
  }>;
  cartCount: number;
  csrfToken: string;
  status: string | null;
  error: string | null;
}

export function OrdersPage(props: OrdersProps): Child {
  return layout({
    title: 'Pesanan Saya',
    csrfToken: props.csrfToken,
    user: props.user,
    cartCount: props.cartCount,
    status: props.status,
    error: props.error,
    children: [
      h('h1', {}, 'Pesanan saya'),
      props.orders.length === 0
        ? h('p', { class: 'muted' }, 'Belum ada pesanan. ', h('a', { href: '/' }, 'Mulai belanja'))
        : props.orders.map(({ order, items }) =>
            h(
              'section',
              { class: 'card' },
              h('div', { class: 'toolbar' }, h('h2', {}, `#${order.id}`), h('span', { class: 'badge badge-status' }, order.status)),
              h('p', { class: 'muted' }, order.created_at.slice(0, 19).replace('T', ' ')),
              h(
                'ul',
                { class: 'lines' },
                items.map((item) => h('li', {}, `${item.name} × ${item.quantity} — ${formatPrice(item.price * item.quantity)}`)),
              ),
              h('p', { class: 'total' }, `Total: ${formatPrice(order.total)}`),
            ),
          ),
    ],
  });
}
