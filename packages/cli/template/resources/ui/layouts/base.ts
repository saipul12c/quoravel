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

/** Shared page shell (SSR). */
export function layout(props: LayoutProps): Child {
  return h(
    'div',
    { class: 'shell' },
    h(
      'header',
      { class: 'topbar' },
      h('a', { href: '/', class: 'brand' }, h('span', { class: 'brand-mark' }, 'Q'), 'Quoravel'),
      h(
        'nav',
        { class: 'nav' },
        props.user
          ? h(
              'form',
              { method: 'post', action: '/logout', class: 'inline-form' },
              h('input', { type: 'hidden', name: '_token', value: props.csrfToken }),
              h('span', { class: 'user-pill' }, `Halo, ${props.user.name}`),
              h('button', { class: 'btn btn-ghost', type: 'submit' }, 'Keluar'),
            )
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
    h(
      'footer',
      { class: 'footer' },
      'Dibangun dengan Quoravel 0.1.0-beta · Signals tanpa Virtual DOM',
    ),
  );
}
