import { v } from '@quoravel/bridge';

/** Shared action identity: the server and client must hash the same file path. */
export const TODO_ACTION_FILE = 'app/Actions/todo.ts';

export const toggleTodoInput = v.object({ id: v.number({ int: true, min: 1 }) });
export const deleteTodoInput = v.object({ id: v.number({ int: true, min: 1 }) });
