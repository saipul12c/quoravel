import type { Child } from '@quoravel/ui';
import { h } from '@quoravel/ui';
import { layout } from '../layouts/base';

export interface RegisterProps {
  csrfToken: string;
  error: string | null;
  values: { name: string; email: string };
}

export function RegisterPage(props: RegisterProps): Child {
  return layout({
    title: 'Daftar',
    csrfToken: props.csrfToken,
    user: null,
    children: h(
      'section',
      { class: 'card auth-card' },
      h('h1', {}, 'Buat akun'),
      props.error ? h('p', { class: 'alert alert-error' }, props.error) : null,
      h(
        'form',
        { method: 'post', action: '/register', class: 'stack' },
        h('input', { type: 'hidden', name: '_token', value: props.csrfToken }),
        h(
          'label',
          { class: 'field' },
          h('span', {}, 'Nama'),
          h('input', { class: 'input', name: 'name', required: true, minlength: 2, value: props.values.name }),
        ),
        h(
          'label',
          { class: 'field' },
          h('span', {}, 'Email'),
          h('input', { class: 'input', type: 'email', name: 'email', required: true, value: props.values.email }),
        ),
        h(
          'label',
          { class: 'field' },
          h('span', {}, 'Password'),
          h('input', { class: 'input', type: 'password', name: 'password', required: true, minlength: 8 }),
        ),
        h('button', { class: 'btn btn-primary', type: 'submit' }, 'Daftar'),
      ),
      h('p', { class: 'muted' }, 'Sudah punya akun? ', h('a', { href: '/login' }, 'Masuk')),
    ),
  });
}
