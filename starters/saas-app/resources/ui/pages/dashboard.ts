import type { Child } from '@quoravel/ui';
import { h } from '@quoravel/ui';
import { layout } from '../layouts/base';

export interface DashboardProps {
  user: { name: string };
  teams: Array<{ id: number; name: string; plan: string; member_role: string }>;
  csrfToken: string;
  status: string | null;
  error: string | null;
}

export function DashboardPage(props: DashboardProps): Child {
  return layout({
    title: 'Dashboard',
    csrfToken: props.csrfToken,
    user: props.user,
    status: props.status,
    error: props.error,
    children: [
      h('h1', {}, `Halo, ${props.user.name}`),
      h(
        'section',
        { class: 'card' },
        h('h2', {}, 'Buat tim baru'),
        h(
          'form',
          { method: 'post', action: '/teams', class: 'row' },
          h('input', { type: 'hidden', name: '_token', value: props.csrfToken }),
          h('input', { class: 'input', name: 'name', required: true, minlength: 2, placeholder: 'Nama tim' }),
          h('button', { class: 'btn btn-primary', type: 'submit' }, 'Buat'),
        ),
      ),
      h(
        'section',
        { class: 'grid' },
        props.teams.length === 0
          ? h('p', { class: 'muted' }, 'Belum ada tim. Buat tim pertama Anda di atas.')
          : props.teams.map((team) =>
              h(
                'article',
                { class: 'card' },
                h('h2', {}, h('a', { href: `/teams/${team.id}` }, team.name)),
                h('p', { class: 'muted' }, `Peran Anda: ${team.member_role}`),
                h('span', { class: `badge badge-${team.plan}` }, team.plan),
              ),
            ),
      ),
    ],
  });
}
