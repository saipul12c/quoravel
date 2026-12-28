import type { Child } from '@quoravel/ui';
import { h } from '@quoravel/ui';
import { layout } from '../layouts/base';

export interface AdminPostsProps {
  posts: Array<{ id: number; title: string; slug: string; published: number; updated_at: string }>;
  user: { name: string };
  csrfToken: string;
  status: string | null;
  error: string | null;
}

export function AdminPostsPage(props: AdminPostsProps): Child {
  return layout({
    title: 'Kelola Post',
    csrfToken: props.csrfToken,
    user: props.user,
    status: props.status,
    error: props.error,
    children: [
      h(
        'div',
        { class: 'toolbar' },
        h('h1', {}, `Post (${props.posts.length})`),
        h('a', { href: '/admin/posts/new', class: 'btn btn-primary' }, '+ Post baru'),
      ),
      h(
        'section',
        { class: 'card' },
        h(
          'div',
          { class: 'table-wrap', role: 'region', 'aria-label': 'Daftar post', tabindex: 0 },
          h(
            'table',
            { class: 'table' },
          h(
            'thead',
            {},
            h('tr', {}, h('th', {}, 'Judul'), h('th', {}, 'Status'), h('th', {}, 'Diperbarui'), h('th', {}, 'Aksi')),
          ),
          h(
            'tbody',
            {},
            props.posts.map((post) =>
              h(
                'tr',
                {},
                h('td', {}, h('a', { href: `/posts/${post.slug}` }, post.title)),
                h('td', {}, post.published ? h('span', { class: 'badge badge-admin' }, 'terbit') : h('span', { class: 'badge badge-member' }, 'draf')),
                h('td', {}, post.updated_at.slice(0, 10)),
                h(
                  'td',
                  { class: 'row' },
                  h('a', { href: `/admin/posts/${post.id}/edit`, class: 'btn btn-sm' }, 'Edit'),
                  h(
                    'form',
                    { method: 'post', action: `/admin/posts/${post.id}/delete`, class: 'inline-form' },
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
