import { actionHash, createRpcClient } from '@quoravel/bridge';
import type { Action, ClientManifest } from '@quoravel/bridge';
import { TODO_ACTION_FILE, deleteTodoInput, toggleTodoInput } from '../../app/Actions/todo.meta';

export interface TodoItem {
  id: number;
  title: string;
  done: number;
}

export interface DeletedTodo {
  id: number;
}

interface TodoRpcActions {
  toggleTodo: Action<{ id: number }, TodoItem>;
  deleteTodo: Action<{ id: number }, DeletedTodo>;
}

let csrfToken = '';

export function setCsrfToken(token: string): void {
  csrfToken = token;
}

/**
 * Client manifest mirrors the server actions. Hashes are computed from the
 * same name + file identity, and the input schemas are shared so validation
 * runs identically on both sides.
 */
const manifest: ClientManifest = {
  toggleTodo: { hash: actionHash('toggleTodo', TODO_ACTION_FILE), input: toggleTodoInput },
  deleteTodo: { hash: actionHash('deleteTodo', TODO_ACTION_FILE), input: deleteTodoInput },
};

export const rpc = createRpcClient<TodoRpcActions>(manifest, {
  csrfToken: () => csrfToken,
});
