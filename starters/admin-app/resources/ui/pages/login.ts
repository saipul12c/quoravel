import type { Child } from '@quoravel/ui';
import { h } from '@quoravel/ui';

export interface LoginProps {
  csrfToken: string;
  error: string | null;
  email: string;
}

export function LoginPage(props: LoginProps): Child {
  return h(
    'main',
    { class: 'auth-shell' },
    h(
      'section',
      { class: 'card auth-card' },
      h('h1', {}, 'Quoravel Admin'),
      h('p', { class: 'muted' }, 'Akun demo: admin@quoravel.dev / password (development).'),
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
  );
}
