import type { Child } from '@quoravel/ui';
import { h } from '@quoravel/ui';
import { layout } from '../layouts/base';

export interface BillingProps {
  user: { name: string };
  teams: Array<{ id: number; name: string; plan: string; member_role: string }>;
  plans: string[];
  csrfToken: string;
  status: string | null;
  error: string | null;
}

export function BillingPage(props: BillingProps): Child {
  return layout({
    title: 'Billing',
    csrfToken: props.csrfToken,
    user: props.user,
    status: props.status,
    error: props.error,
    children: [
      h('h1', {}, 'Billing'),
      h('p', { class: 'muted' }, 'Starter ini menyimpan paket di database. Sambungkan gateway pembayaran pada titik ini untuk produksi.'),
      props.teams.length === 0
        ? h('p', { class: 'muted' }, 'Belum ada tim.')
        : props.teams.map((team) =>
            h(
              'section',
              { class: 'card' },
              h('h2', {}, team.name),
              h('p', { class: 'muted' }, `Paket aktif: ${team.plan} · peran Anda: ${team.member_role}`),
              h(
                'form',
                { method: 'post', action: `/billing/${team.id}/plan`, class: 'row' },
                h('input', { type: 'hidden', name: '_token', value: props.csrfToken }),
                h(
                  'select',
                  { class: 'input', name: 'plan', 'aria-label': `Paket untuk tim ${team.name}` },
                  props.plans.map((plan) => h('option', { value: plan, selected: plan === team.plan }, plan)),
                ),
                h('button', { class: 'btn btn-primary', type: 'submit' }, 'Ubah paket'),
              ),
              team.member_role !== 'owner'
                ? h('p', { class: 'muted small' }, 'Hanya owner yang dapat mengubah paket.')
                : null,
            ),
          ),
    ],
  });
}
