import { defineAction } from '@quoravel/bridge';
import { NotFoundError } from '@quoravel/core';
import { TodoRepository } from '../Models/Todo';
import { requireUser } from '../Support/auth';
import { TODO_ACTION_FILE, deleteTodoInput, toggleTodoInput } from './todo.meta';

export const toggleTodo = defineAction({
  name: 'toggleTodo',
  file: TODO_ACTION_FILE,
  input: toggleTodoInput,
  middleware: [requireUser],
  handler: async (input, ctx) => {
    const todo = await ctx.container.resolve(TodoRepository).toggle(input.id);
    if (!todo) throw new NotFoundError('Todo tidak ditemukan.');
    return todo;
  },
});

export const deleteTodo = defineAction({
  name: 'deleteTodo',
  file: TODO_ACTION_FILE,
  input: deleteTodoInput,
  middleware: [requireUser],
  handler: async (input, ctx) => {
    const removed = await ctx.container.resolve(TodoRepository).remove(input.id);
    if (removed === 0) throw new NotFoundError('Todo tidak ditemukan.');
    return { id: input.id };
  },
});

export const todoActions = { toggleTodo, deleteTodo } as const;
