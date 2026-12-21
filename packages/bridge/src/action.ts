import type { HttpContextContract, Middleware } from '@quoravel/contracts';
import type { Schema } from './schema.js';

export interface ActionDefinition<TInput = undefined, TResult = unknown> {
  name: string;
  /** Relative source path, part of the action hash identity. */
  file?: string;
  input?: Schema<TInput>;
  output?: Schema<unknown>;
  middleware?: Middleware[];
  handler: (input: TInput, ctx: HttpContextContract) => TResult | Promise<TResult>;
}

export interface Action<TInput = undefined, TResult = unknown> {
  readonly __qAction: true;
  readonly name: string;
  readonly file: string;
  readonly input?: Schema<TInput>;
  readonly output?: Schema<unknown>;
  readonly middleware: Middleware[];
  readonly handler: (input: TInput, ctx: HttpContextContract) => TResult | Promise<TResult>;
}

/**
 * Declares a server action. It is exposed as `POST /_quoravel/rpc/<hash>`
 * and callable from the UI through the generated RPC client.
 */
export function defineAction<TInput = undefined, TResult = unknown>(
  definition: ActionDefinition<TInput, TResult>,
): Action<TInput, TResult> {
  return {
    __qAction: true,
    name: definition.name,
    file: definition.file ?? '',
    ...(definition.input ? { input: definition.input } : {}),
    ...(definition.output ? { output: definition.output } : {}),
    middleware: definition.middleware ?? [],
    handler: definition.handler,
  };
}

export function isAction(value: unknown): value is Action<unknown, unknown> {
  return typeof value === 'object' && value !== null && (value as Action<unknown, unknown>).__qAction === true;
}
