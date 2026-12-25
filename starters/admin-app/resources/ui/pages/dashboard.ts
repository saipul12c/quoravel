import type { Child } from '@quoravel/ui';
import { h } from '@quoravel/ui';
import { layout } from '../layouts/base';

export interface DashboardProps {
  user: { name: string; role: string };
  csrfToken: string;
  stats: { users: number; admins: number };
  latest: Array<{ id: number; name: string; email: string; role: string }>;
  status: string | null;
  error: string | null;
}

function statCard(label: string, value: number): Child {
  return h('div', { class: 'card stat' }, h('span', { class: 'muted' }, label), h('strong', {}, String(value)));
}

export function DashboardPage(props: DashboardProps): Child {
  return layout({
    title: 'Dashboard',
    user: props.user,
    csrfToken: props.csrfToken,
    status: props.status,
    error: props.error,
    children: [
      h(
        'section',
        { class: 'grid' },
        statCard('Total pengguna', props.stats.users),
        statCard('Administrator', props.stats.admins),
        statCard('Role tersedia', 2),
      ),
      h(
        'section',
        { class: 'card' },
        h('h2', {}, 'Pengguna terbaru'),
        h(
          'div',
          { class: 'table-wrap', role: 'region', 'aria-label': 'Pengguna terbaru', tabindex: 0 },
          h(
            'table',
            { class: 'table' },
          h('thead', {}, h('tr', {}, h('th', {}, 'Nama'), h('th', {}, 'Email'), h('th', {}, 'Role'))),
          h(
            'tbody',
            {},
            props.latest.map((user) =>
              h(
                'tr',
                {},
                h('td', {}, user.name),
                h('td', {}, user.email),
                h('td', {}, h('span', { class: `badge badge-${user.role}` }, user.role)),
              ),
            ),
          ),
          ),
        ),
      ),
    ],
  });
}
