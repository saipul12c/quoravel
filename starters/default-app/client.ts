import { hydrate } from '@quoravel/ui';
import { h } from '@quoravel/ui';
import { Counter } from './resources/ui/components/Counter';
import { TodoList } from './resources/ui/components/TodoList';
import { AIChat } from './resources/ui/components/AIChat';
import { setCsrfToken } from './resources/ui/rpc';
import type { TodoItem } from './resources/ui/rpc';

interface AppState {
  csrfToken?: string;
  todos?: TodoItem[];
}

const stateElement = document.getElementById('__QUORAVEL_STATE__');
const state = JSON.parse(stateElement?.textContent ?? '{}') as AppState;
setCsrfToken(state.csrfToken ?? '');

// Island hydration: each SSR island is hydrated with the same component tree.
for (const island of document.querySelectorAll<HTMLElement>('[data-island]')) {
  switch (island.dataset.island) {
    case 'counter':
      hydrate(h(Counter, { initial: Number(island.dataset.initial ?? 0) }), island);
      break;
    case 'todo-list':
      hydrate(h(TodoList, { todos: state.todos ?? [] }), island);
      break;
    case 'ai-chat':
      hydrate(h(AIChat, { csrfToken: state.csrfToken ?? '' }), island);
      break;
  }
}
