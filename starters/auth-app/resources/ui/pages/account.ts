import type { Child } from '@quoravel/ui';
import { h } from '@quoravel/ui';
import { layout } from '../layouts/base';

export interface AccountProps {
  user: { id: number; name: string; email: string; role: string; created_at: string };
  csrfToken: string;
  status: string | null;
  error: string | null;
}

export function AccountPage(props: AccountProps): Child {
  return layout({
    title: 'Akun',
    csrfToken: props.csrfToken,
    user: props.user,
    status: props.status,
    error: props.error,
    children: [
      h(
        'section',
        { class: 'card' },
        h('h2', {}, 'Profil'),
        h('p', { class: 'muted' }, `ID ${props.user.id} · role ${props.user.role} · sejak ${props.user.created_at.slice(0, 10)}`),
        h(
          'form',
          { method: 'post', action: '/account', class: 'stack' },
          h('input', { type: 'hidden', name: '_token', value: props.csrfToken }),
          h(
            'label',
            { class: 'field' },
            h('span', {}, 'Nama'),
            h('input', { class: 'input', name: 'name', required: true, value: props.user.name }),
          ),
          h(
            'label',
            { class: 'field' },
            h('span', {}, 'Email'),
            h('input', { class: 'input', type: 'email', name: 'email', required: true, value: props.user.email }),
          ),
          h('button', { class: 'btn btn-primary', type: 'submit' }, 'Simpan profil'),
        ),
      ),
      h(
        'section',
        { class: 'card' },
        h('h2', {}, 'Ubah password'),
        h(
          'form',
          { method: 'post', action: '/account/password', class: 'stack' },
          h('input', { type: 'hidden', name: '_token', value: props.csrfToken }),
          h(
            'label',
            { class: 'field' },
            h('span', {}, 'Password saat ini'),
            h('input', { class: 'input', type: 'password', name: 'current_password', required: true }),
          ),
          h(
            'label',
            { class: 'field' },
            h('span', {}, 'Password baru'),
            h('input', { class: 'input', type: 'password', name: 'password', required: true, minlength: 8 }),
          ),
          h('button', { class: 'btn btn-primary', type: 'submit' }, 'Perbarui password'),
        ),
      ),
    ],
  });
}
