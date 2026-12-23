import { Show, computed, defineComponent, h, signal } from '@quoravel/ui';

/** Island demo: signals, computed and Show with fine-grained DOM updates. */
export const Counter = defineComponent({
  name: 'Counter',
  props: { initial: { type: 'number', default: 0 } },
  setup(props) {
    const count = signal(Number(props.initial ?? 0));
    const doubled = computed(() => count.value * 2);

    return () =>
      h(
        'div',
        { class: 'card' },
        h('h2', {}, 'Signals'),
        h(
          'div',
          { class: 'counter-value' },
          h('strong', {}, () => String(count.value)),
          h('span', { class: 'muted' }, () => ` · ganda ${doubled.value}`),
        ),
        h(
          'div',
          { class: 'row' },
          h('button', { class: 'btn', onClick: () => (count.value -= 1) }, '−'),
          h('button', { class: 'btn btn-primary', onClick: () => (count.value += 1) }, '+'),
          h('button', { class: 'btn btn-ghost', onClick: () => (count.value = 0) }, 'Reset'),
        ),
        Show({
          when: () => count.value >= 10,
          children: () => h('p', { class: 'alert alert-success' }, 'Nilai sudah besar!'),
        }),
      );
  },
});
