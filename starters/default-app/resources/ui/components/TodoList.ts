import { For, defineComponent, h, signal } from '@quoravel/ui';
import { rpc } from '../rpc';
import type { TodoItem } from '../rpc';

/** Island demo: calls server actions through the typed bridge client. */
export const TodoList = defineComponent({
  name: 'TodoList',
  props: { todos: { type: 'array', required: true } },
  setup(props) {
    const todos = signal<TodoItem[]>(props.todos as TodoItem[]);
    const busyId = signal<number | null>(null);
    const error = signal<string | null>(null);

    const run = async (id: number, job: () => Promise<unknown>): Promise<void> => {
      busyId.value = id;
      error.value = null;
      try {
        await job();
      } catch (cause) {
        error.value = cause instanceof Error ? cause.message : 'Terjadi kesalahan.';
      } finally {
        busyId.value = null;
      }
    };

    const toggle = (todo: TodoItem): void => {
      void run(todo.id, async () => {
        const updated = await rpc.toggleTodo({ id: todo.id });
        todos.value = todos.value.map((item) =>
          item.id === todo.id ? { ...item, done: updated.done } : item,
        );
      });
    };

    const remove = (todo: TodoItem): void => {
      void run(todo.id, async () => {
        await rpc.deleteTodo({ id: todo.id });
        todos.value = todos.value.filter((item) => item.id !== todo.id);
      });
    };

    return () =>
      h(
        'div',
        { class: 'card' },
        h('h2', {}, 'Todo via Bridge RPC'),
        h('p', { class: 'muted' }, 'Aksi server dipanggil dari komponen dengan validasi bersama.'),
        () => (error.value ? h('p', { class: 'alert alert-error' }, error.value) : null),
        h(
          'ul',
          { class: 'todo-list' },
          For({
            each: () => todos.value,
            children: (todo) =>
              h(
                'li',
                { class: todo.done ? 'done' : '' },
                h('span', { class: 'todo-title' }, todo.title),
                h(
                  'button',
                  {
                    class: 'btn btn-sm',
                    disabled: () => busyId.value === todo.id,
                    onClick: () => toggle(todo),
                  },
                  todo.done ? '↺' : '✓',
                ),
                h(
                  'button',
                  {
                    class: 'btn btn-sm btn-ghost',
                    disabled: () => busyId.value === todo.id,
                    onClick: () => remove(todo),
                  },
                  '✕',
                ),
              ),
          }),
        ),
        () =>
          todos.value.length === 0 ? h('p', { class: 'muted' }, 'Belum ada todo.') : null,
      );
  },
});
