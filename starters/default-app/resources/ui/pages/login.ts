import type { Child } from '@quoravel/ui';
import { h } from '@quoravel/ui';
import { layout } from '../layouts/base';

export interface LoginProps {
  csrfToken: string;
  error: string | null;
  email?: string;
}

export function LoginPage(props: LoginProps): Child {
  return layout({
    title: 'Masuk',
    user: null,
    status: null,
    error: null,
    csrfToken: props.csrfToken,
    children: h(
      'section',
      { class: 'auth-card card' },
      h('h1', {}, 'Masuk'),
      h('p', { class: 'muted' }, 'Gunakan akun demo: demo@quoravel.dev / password'),
      props.error ? h('p', { class: 'alert alert-error' }, props.error) : null,
      h(
        'form',
        { method: 'post', action: '/login', class: 'stack' },
        h('input', { type: 'hidden', name: '_token', value: props.csrfToken }),
        h('label', { class: 'field' }, h('span', {}, 'Email'), h('input', { type: 'email', name: 'email', required: true, class: 'input', value: props.email ?? '' })),
        h('label', { class: 'field' }, h('span', {}, 'Password'), h('input', { type: 'password', name: 'password', required: true, class: 'input' })),
        h('button', { type: 'submit', class: 'btn btn-primary' }, 'Masuk'),
      ),
    ),
  });
}
