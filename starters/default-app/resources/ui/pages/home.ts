import type { Child } from '@quoravel/ui';
import { h } from '@quoravel/ui';
import { Counter } from '../components/Counter';
import { TodoList } from '../components/TodoList';
import { AIChat } from '../components/AIChat';
import { layout } from '../layouts/base';

export interface HomeProps {
  todos: Array<{ id: number; title: string; done: number }>;
  user: { name: string } | null;
  csrfToken: string;
  status: string | null;
  error: string | null;
}

export function HomePage(props: HomeProps): Child {
  return layout({
    title: 'Beranda',
    user: props.user,
    status: props.status,
    error: props.error,
    csrfToken: props.csrfToken,
    children: [
      h(
        'section',
        { class: 'hero' },
        h('p', { class: 'eyebrow' }, 'Full-stack TypeScript framework'),
        h('h1', {}, 'Ekosistem Quoravel'),
        h(
          'p',
          { class: 'lead' },
          'Backend ala Laravel, UI reaktif fine-grained berbasis signals, bridge tipe-aman, ORM, dan keamanan dalam satu monorepo.',
        ),
      ),
      h(
        'section',
        { class: 'grid' },
        h(
          'div',
          { class: 'card' },
          h('h2', {}, 'Tambah todo'),
          h(
            'form',
            { method: 'post', action: '/todos', class: 'stack' },
            h('input', { type: 'hidden', name: '_token', value: props.csrfToken }),
            h('input', {
              type: 'text',
              name: 'title',
              placeholder: 'Mis. Menulis dokumentasi',
              required: true,
              maxlength: 200,
              class: 'input',
            }),
            h('button', { type: 'submit', class: 'btn btn-primary' }, 'Simpan'),
          ),
          h('p', { class: 'muted small' }, 'Form klasik dengan proteksi CSRF bawaan.'),
        ),
        h('div', { 'data-island': 'counter', 'data-initial': '0' }, h(Counter, { initial: 0 })),
        h('div', { 'data-island': 'todo-list' }, h(TodoList, { todos: props.todos })),
        h('div', { 'data-island': 'ai-chat' }, h(AIChat, { csrfToken: props.csrfToken })),
      ),
    ],
  });
}
