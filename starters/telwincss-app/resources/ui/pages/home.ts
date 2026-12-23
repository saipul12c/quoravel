import type { Child } from '@quoravel/ui';
import { h } from '@quoravel/ui';
import { telwinClass } from '../../../app/Support/telwin';

export function HomePage(): Child {
  return h(
    'main',
    { class: 'container' },
    h(
      'section',
      { class: telwinClass('hero', 'stack') },
      h('p', { class: 'eyebrow' }, 'create-quoravel-telwincss'),
      h('h1', { class: 'title' }, 'Quoravel × Tailwind CSS 4.3.0'),
      h(
        'p',
        { class: 'lead' },
        'Starter frontend yang memuat stylesheet Tailwind CSS resmi langsung dari paket yang terpasang, tanpa menyalin build.',
      ),
      h('a', { class: telwinClass('btn', 'btn-primary'), href: '#' }, 'Tombol Tailwind'),
    ),
    h(
      'section',
      { class: 'grid' },
      card('Utility-first', 'Kelas Telwin dipakai langsung pada komponen @quoravel/ui.'),
      card('Versi terkunci', 'telwin.config.ts mengunci versi 4.3.0 dan path entry.'),
      card('SSR', 'Markup dirender di server; CSS dilayani dari route /assets/telwin.css.'),
    ),
  );
}

function card(title: string, description: string): Child {
  return h(
    'article',
    { class: telwinClass('card', 'stack') },
    h('h2', {}, title),
    h('p', { class: 'muted' }, description),
  );
}
