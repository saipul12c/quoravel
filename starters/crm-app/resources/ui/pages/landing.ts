import type { Child } from '@quoravel/ui';
import { h } from '@quoravel/ui';
import { layout } from '../layouts/base';
export function LandingPage(props: { user: { name: string } | null }): Child {
  return layout({ title: 'Quoravel CRM', csrfToken: '', user: props.user, children: h('section', { class: 'hero' },
    h('p', { class: 'eyebrow' }, 'CUSTOMER RELATIONSHIP MANAGEMENT'),
    h('h1', {}, 'Pelanggan, pipeline, dan aktivitas dalam satu workspace'),
    h('p', { class: 'lead' }, 'CRM multi-workspace dengan data pelanggan terisolasi.'),
    h('a', { class: 'btn btn-primary', href: props.user ? '/dashboard' : '/login' }, props.user ? 'Buka CRM' : 'Masuk')) });
}
