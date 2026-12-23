import type { Child } from '@quoravel/ui';
import { h } from '@quoravel/ui';

export interface LayoutProps {
  title: string;
  csrfToken: string;
  user: { name: string; role: string } | null;
  status?: string | null;
  error?: string | null;
  children: Child;
}

/** Shared admin shell (SSR). */
export function layout(props: LayoutProps): Child {
  return h(
    'div',
    { class: 'shell' },
    h(
      'aside',
      { class: 'sidebar' },
      h('a', { href: '/', class: 'brand' }, h('span', { class: 'brand-mark' }, 'Q'), 'Quoravel Admin'),
      h(
        'nav',
        { class: 'nav' },
        h('a', { href: '/' }, 'Dashboard'),
        h('a', { href: '/admin/users' }, 'Pengguna'),
      ),
    ),
    h(
      'div',
      { class: 'main' },
      h(
        'header',
        { class: 'topbar' },
        h('h1', {}, props.title),
        props.user
          ? h(
              'div',
              { class: 'user' },
              h('span', { class: 'user-pill' }, `${props.user.name} · ${props.user.role}`),
              h(
                'form',
                { method: 'post', action: '/logout', class: 'inline-form' },
                h('input', { type: 'hidden', name: '_token', value: props.csrfToken }),
                h('button', { class: 'btn btn-ghost', type: 'submit' }, 'Keluar'),
              ),
            )
          : null,
      ),
      h(
        'main',
        { class: 'content' },
        props.status ? h('div', { class: 'alert alert-success' }, props.status) : null,
        props.error ? h('div', { class: 'alert alert-error' }, props.error) : null,
        props.children,
      ),
    ),
  );
}
