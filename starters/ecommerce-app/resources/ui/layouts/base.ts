import type { Child } from '@quoravel/ui';
import { h } from '@quoravel/ui';

export interface LayoutProps {
  title: string;
  csrfToken: string;
  user: { name: string; role?: string } | null;
  cartCount: number;
  status?: string | null;
  error?: string | null;
  children: Child;
}

export function layout(props: LayoutProps): Child {
  return h(
    'div',
    { class: 'shell' },
    h(
      'header',
      { class: 'topbar' },
      h('a', { href: '/', class: 'brand' }, h('span', { class: 'brand-mark' }, 'Q'), 'Quoravel Store'),
      h(
        'nav',
        { class: 'nav' },
        h('a', { href: '/cart', class: 'btn btn-ghost' }, `Keranjang (${props.cartCount})`),
        props.user
          ? [
              h('a', { href: '/orders', class: 'btn btn-ghost' }, 'Pesanan'),
              props.user.role === 'admin' ? h('a', { href: '/admin/orders', class: 'btn btn-ghost' }, 'Admin') : null,
              h(
                'form',
                { method: 'post', action: '/logout', class: 'inline-form' },
                h('input', { type: 'hidden', name: '_token', value: props.csrfToken }),
                h('button', { class: 'btn btn-ghost', type: 'submit' }, 'Keluar'),
              ),
            ]
          : h('a', { href: '/login', class: 'btn btn-ghost' }, 'Masuk'),
      ),
    ),
    h(
      'main',
      { class: 'content' },
      props.status ? h('div', { class: 'alert alert-success' }, props.status) : null,
      props.error ? h('div', { class: 'alert alert-error' }, props.error) : null,
      props.children,
    ),
    h('footer', { class: 'footer' }, 'Quoravel Store · contoh e-commerce full stack'),
  );
}
