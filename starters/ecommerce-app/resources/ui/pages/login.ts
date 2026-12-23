import type { Child } from '@quoravel/ui';
import { h } from '@quoravel/ui';
import { layout } from '../layouts/base';

export interface LoginProps {
  csrfToken: string;
  error: string | null;
  email: string;
}

export function LoginPage(props: LoginProps): Child {
  return layout({
    title: 'Masuk',
    csrfToken: props.csrfToken,
    user: null,
    cartCount: 0,
    children: h(
      'section',
      { class: 'card auth-card' },
      h('h1', {}, 'Masuk'),
      h('p', { class: 'muted' }, 'Demo: admin@quoravel.dev / password atau buyer@quoravel.dev / password'),
      props.error ? h('p', { class: 'alert alert-error' }, props.error) : null,
      h(
        'form',
        { method: 'post', action: '/login', class: 'stack' },
        h('input', { type: 'hidden', name: '_token', value: props.csrfToken }),
        h(
          'label',
          { class: 'field' },
          h('span', {}, 'Email'),
          h('input', { class: 'input', type: 'email', name: 'email', required: true, value: props.email }),
        ),
        h(
          'label',
          { class: 'field' },
          h('span', {}, 'Password'),
          h('input', { class: 'input', type: 'password', name: 'password', required: true }),
        ),
        h('button', { class: 'btn btn-primary', type: 'submit' }, 'Masuk'),
      ),
    ),
  });
}
