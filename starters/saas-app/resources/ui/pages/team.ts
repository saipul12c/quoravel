import type { Child } from '@quoravel/ui';
import { h } from '@quoravel/ui';
import { layout } from '../layouts/base';

export interface TeamProps {
  team: { id: number; name: string; slug: string; plan: string; created_at: string };
  members: Array<{ user: { id: number; name: string; email: string }; role: string }>;
  currentUser: { name: string };
  membershipRole: string;
  csrfToken: string;
  status: string | null;
  error: string | null;
}

export function TeamPage(props: TeamProps): Child {
  return layout({
    title: props.team.name,
    csrfToken: props.csrfToken,
    user: props.currentUser,
    status: props.status,
    error: props.error,
    children: [
      h(
        'div',
        { class: 'toolbar' },
        h('div', {}, h('h1', {}, props.team.name), h('p', { class: 'muted' }, `/${props.team.slug} · peran Anda: ${props.membershipRole}`)),
        h('div', { class: 'row' }, h('span', { class: `badge badge-${props.team.plan}` }, props.team.plan), h('a', { href: '/billing', class: 'btn btn-ghost' }, 'Kelola billing')),
      ),
      h(
        'section',
        { class: 'card' },
        h('h2', {}, `Anggota (${props.members.length})`),
        h(
          'table',
          { class: 'table' },
          h('thead', {}, h('tr', {}, h('th', {}, 'Nama'), h('th', {}, 'Email'), h('th', {}, 'Peran'))),
          h(
            'tbody',
            {},
            props.members.map((member) =>
              h(
                'tr',
                {},
                h('td', {}, member.user.name),
                h('td', {}, member.user.email),
                h('td', {}, h('span', { class: 'badge badge-member' }, member.role)),
              ),
            ),
          ),
        ),
      ),
      h('a', { href: '/dashboard', class: 'btn btn-ghost' }, '← Kembali ke dashboard'),
    ],
  });
}
