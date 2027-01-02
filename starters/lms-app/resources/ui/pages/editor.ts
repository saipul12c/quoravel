import type { Child } from '@quoravel/ui';
import { h } from '@quoravel/ui';
import { layout } from '../layouts/base';

export interface EditorProps {
  post: { id: number; title: string; excerpt: string; body: string; published: number } | null;
  user: { name: string };
  csrfToken: string;
  error: string | null;
}

export function EditorPage(props: EditorProps): Child {
  const editing = props.post !== null;

  return layout({
    title: editing ? 'Edit Post' : 'Post Baru',
    csrfToken: props.csrfToken,
    user: props.user,
    error: props.error,
    children: h(
      'section',
      { class: 'card' },
      h('h1', {}, editing ? 'Edit post' : 'Post baru'),
      h(
        'form',
        {
          method: 'post',
          action: editing ? `/admin/posts/${props.post!.id}` : '/admin/posts',
          class: 'stack',
        },
        h('input', { type: 'hidden', name: '_token', value: props.csrfToken }),
        h(
          'label',
          { class: 'field' },
          h('span', {}, 'Judul'),
          h('input', { class: 'input', name: 'title', required: true, minlength: 3, value: props.post?.title ?? '' }),
        ),
        h(
          'label',
          { class: 'field' },
          h('span', {}, 'Ringkasan'),
          h('input', { class: 'input', name: 'excerpt', maxlength: 300, value: props.post?.excerpt ?? '' }),
        ),
        h(
          'label',
          { class: 'field' },
          h('span', {}, 'Isi'),
          h('textarea', { class: 'input', name: 'body', rows: 12, required: true }, props.post?.body ?? ''),
        ),
        h(
          'label',
          { class: 'checkbox' },
          h('input', { type: 'checkbox', name: 'published', checked: editing ? props.post!.published === 1 : true }),
          ' Terbitkan',
        ),
        h(
          'div',
          { class: 'row' },
          h('button', { class: 'btn btn-primary', type: 'submit' }, editing ? 'Simpan perubahan' : 'Buat post'),
          h('a', { href: '/admin', class: 'btn btn-ghost' }, 'Batal'),
        ),
      ),
    ),
  });
}
