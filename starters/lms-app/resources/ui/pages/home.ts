import type { Child } from '@quoravel/ui';
import { h } from '@quoravel/ui';
import { layout } from '../layouts/base';

export interface HomeProps {
  posts: Array<{ id: number; title: string; slug: string; excerpt: string; created_at: string }>;
  user: { name: string } | null;
}

export function HomePage(props: HomeProps): Child {
  return layout({
    title: 'Blog',
    csrfToken: '',
    user: props.user,
    children: [
      h(
        'section',
        { class: 'hero' },
        h('p', { class: 'eyebrow' }, 'create-quoravel-blog'),
        h('h1', {}, 'Catatan dari tim'),
        h('p', { class: 'lead' }, 'Post publik plus editor admin yang dilindungi sesi dan CSRF.'),
      ),
      h(
        'section',
        { class: 'post-list' },
        props.posts.map((post) =>
          h(
            'article',
            { class: 'card' },
            h('h2', {}, h('a', { href: `/posts/${post.slug}` }, post.title)),
            h('p', { class: 'muted' }, post.created_at.slice(0, 10)),
            h('p', {}, post.excerpt || 'Tanpa ringkasan.'),
            h('a', { href: `/posts/${post.slug}`, class: 'btn btn-ghost' }, 'Baca selengkapnya →'),
          ),
        ),
      ),
    ],
  });
}
