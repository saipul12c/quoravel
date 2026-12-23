import type { Child } from '@quoravel/ui';
import { h } from '@quoravel/ui';
import { Counter } from '../components/Counter';

export interface HomeProps {
  initial: number;
}

export function HomePage(props: HomeProps): Child {
  return h(
    'main',
    { class: 'shell' },
    h(
      'header',
      { class: 'hero' },
      h('p', { class: 'eyebrow' }, 'create-quoravel-frontend'),
      h('h1', {}, 'Frontend Quoravel'),
      h(
        'p',
        { class: 'lead' },
        'SSR pertama, lalu hydration island dengan signals fine-grained tanpa Virtual DOM.',
      ),
    ),
    h(
      'section',
      { class: 'grid' },
      h(
        'div',
        { 'data-island': 'counter', 'data-initial': String(props.initial) },
        h(Counter, { initial: props.initial }),
      ),
    ),
  );
}
