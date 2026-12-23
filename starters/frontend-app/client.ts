import { h, hydrate } from '@quoravel/ui';
import { Counter } from './resources/ui/components/Counter';

interface AppState {
  counter?: number;
}

const stateElement = document.getElementById('__QUORAVEL_STATE__');
const state = JSON.parse(stateElement?.textContent ?? '{}') as AppState;

// Island hydration: only the islands present in the SSR markup are mounted.
for (const island of document.querySelectorAll<HTMLElement>('[data-island]')) {
  switch (island.dataset.island) {
    case 'counter':
      hydrate(
        h(Counter, { initial: Number(island.dataset.initial ?? state.counter ?? 0) }),
        island,
      );
      break;
  }
}
