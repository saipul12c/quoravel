import type { Child } from '@quoravel/ui';
import { h } from '@quoravel/ui';
import { layout } from '../layouts/base';

export interface UsersPageProps {
  user: { name: string; role: string };
  userId: number;
  csrfToken: string;
  users: Array<{ id: number; name: string; email: string; role: string; created_at: string }>;
  status: string | null;
  error: string | null;
}

export function UsersPage(props: UsersPageProps): Child {
  return layout({
    title: 'Pengguna',
    user: props.user,
    csrfToken: props.csrfToken,
    status: props.status,
    error: props.error,
    children: [
      h(
        'section',
        { class: 'card' },
        h('h2', {}, 'Tambah pengguna'),
        h(
          'form',
          { method: 'post', action: '/admin/users', class: 'form-grid' },
          h('input', { type: 'hidden', name: '_token', value: props.csrfToken }),
          h(
            'label',
            { class: 'field' },
            h('span', {}, 'Nama'),
            h('input', { class: 'input', name: 'name', required: true }),
          ),
          h(
            'label',
            { class: 'field' },
            h('span', {}, 'Email'),
            h('input', { class: 'input', type: 'email', name: 'email', required: true }),
          ),
          h(
            'label',
            { class: 'field' },
            h('span', {}, 'Password'),
            h('input', { class: 'input', type: 'password', name: 'password', required: true, minlength: 8 }),
          ),
          h(
            'label',
            { class: 'field' },
            h('span', {}, 'Role'),
            h('select', { class: 'input', name: 'role' }, h('option', { value: 'member' }, 'member'), h('option', { value: 'admin' }, 'admin')),
          ),
          h('button', { class: 'btn btn-primary', type: 'submit' }, 'Simpan'),
        ),
      ),
      h(
        'section',
        { class: 'card' },
        h('h2', {}, `Daftar pengguna (${props.users.length})`),
        h(
          'div',
          { class: 'table-wrap', role: 'region', 'aria-label': 'Daftar pengguna', tabindex: 0 },
          h(
            'table',
            { class: 'table' },
            h(
              'thead',
              {},
              h(
                'tr',
                {},
                h('th', {}, 'ID'),
                h('th', {}, 'Nama'),
                h('th', {}, 'Email'),
                h('th', {}, 'Role'),
                h('th', {}, 'Aksi'),
              ),
            ),
            h(
              'tbody',
              {},
              props.users.map((user) =>
                h(
                  'tr',
                  {},
                  h('td', {}, String(user.id)),
                  h('td', {}, user.name),
                  h('td', {}, user.email),
                  h('td', {}, h('span', { class: `badge badge-${user.role}` }, user.role)),
                  h(
                    'td',
                    {},
                    user.id === props.userId
                      ? h('span', { class: 'muted' }, 'akun Anda')
                      : h(
                          'form',
                          { method: 'post', action: `/admin/users/${user.id}/delete`, class: 'inline-form' },
                          h('input', { type: 'hidden', name: '_token', value: props.csrfToken }),
                          h('button', { class: 'btn btn-danger btn-sm', type: 'submit' }, 'Hapus'),
                        ),
                  ),
                ),
              ),
            ),
          ),
        ),
      ),

    ],
  });
}
