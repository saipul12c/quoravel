import type { Child } from '@quoravel/ui';
import { h } from '@quoravel/ui';
import { layout } from '../layouts/base';

export interface PostProps {
  post: { title: string; body: string; created_at: string; updated_at: string; published: number };
  user: { name: string } | null;
}

export function PostPage(props: PostProps): Child {
  return layout({
    title: props.post.title,
    csrfToken: '',
    user: props.user,
    children: h(
      'article',
      { class: 'card article' },
      props.post.published ? null : h('p', { class: 'alert alert-error' }, 'Draf: hanya terlihat oleh pengguna terautentikasi.'),
      h('h1', {}, props.post.title),
      h('p', { class: 'muted' }, `Dipublikasikan ${props.post.created_at.slice(0, 10)} · diperbarui ${props.post.updated_at.slice(0, 10)}`),
      h('div', { class: 'prose' }, props.post.body),
      h('a', { href: '/', class: 'btn btn-ghost' }, '← Kembali'),
    ),
  });
}
