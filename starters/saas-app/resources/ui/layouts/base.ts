import type { Child } from '@quoravel/ui';
import { h } from '@quoravel/ui';

export interface LayoutProps {
  title: string;
  csrfToken: string;
  user: { name: string } | null;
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
      h('a', { href: '/', class: 'brand' }, h('span', { class: 'brand-mark' }, 'Q'), 'Quoravel SaaS'),
      h(
        'nav',
        { class: 'nav' },
        props.user
          ? [
              h('a', { href: '/dashboard', class: 'btn btn-ghost' }, 'Dashboard'),
              h('a', { href: '/billing', class: 'btn btn-ghost' }, 'Billing'),
              h(
                'form',
                { method: 'post', action: '/logout', class: 'inline-form' },
                h('input', { type: 'hidden', name: '_token', value: props.csrfToken }),
                h('button', { class: 'btn btn-ghost', type: 'submit' }, 'Keluar'),
              ),
            ]
          : h('a', { href: '/login', class: 'btn btn-primary' }, 'Masuk'),
      ),
    ),
    h(
      'main',
      { class: 'content' },
      props.status ? h('div', { class: 'alert alert-success' }, props.status) : null,
      props.error ? h('div', { class: 'alert alert-error' }, props.error) : null,
      props.children,
    ),
  );
}
