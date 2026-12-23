import type { Child } from '@quoravel/ui';
import { h } from '@quoravel/ui';
import { layout } from '../layouts/base';

export interface LandingProps {
  user: { name: string } | null;
}

const PLANS = [
  { name: 'Free', price: 'Rp0', features: ['1 tim', '3 anggota', 'Komunitas'] },
  { name: 'Pro', price: 'Rp149rb', features: ['5 tim', '25 anggota', 'Dukungan prioritas'] },
  { name: 'Enterprise', price: 'Hubungi kami', features: ['Tim tak terbatas', 'SSO', 'SLA'] },
];

export function LandingPage(props: LandingProps): Child {
  return layout({
    title: 'Beranda',
    csrfToken: '',
    user: props.user,
    children: [
      h(
        'section',
        { class: 'hero' },
        h('p', { class: 'eyebrow' }, 'create-quoravel-saas'),
        h('h1', {}, 'Kelola tim dan langganan dalam satu tempat'),
        h('p', { class: 'lead' }, 'Starter SaaS dengan autentikasi, tim, anggota, dan halaman billing siap pakai.'),
        h('a', { href: props.user ? '/dashboard' : '/login', class: 'btn btn-primary' }, props.user ? 'Buka dashboard' : 'Mulai sekarang'),
      ),
      h(
        'section',
        { class: 'pricing' },
        PLANS.map((plan) =>
          h(
            'article',
            { class: 'card' },
            h('h2', {}, plan.name),
            h('p', { class: 'price' }, plan.price),
            h('ul', { class: 'features' }, plan.features.map((feature) => h('li', {}, `✓ ${feature}`))),
          ),
        ),
      ),
    ],
  });
}
