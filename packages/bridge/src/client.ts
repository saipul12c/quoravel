import type { Action } from './action.js';
import { ActionError } from './errors.js';
import type { ClientManifest } from './manifest.js';

export interface RpcClientOptions {
  /** Base path, defaults to `/_quoravel/rpc`. */
  endpoint?: string;
  fetch?: typeof fetch;
  csrfToken?: () => string | undefined | Promise<string | undefined>;
  credentials?: RequestCredentials;
  onValidationError?: (fields: Record<string, string[]>) => void;
}

/** Typed client: each action becomes an async function with inferred input/result. */
export type RpcClient<TActions extends object> = {
  [K in keyof TActions]: TActions[K] extends Action<infer TInput, infer TResult>
    ? (input: TInput) => Promise<TResult>
    : never;
};

interface RpcPayload {
  ok?: boolean;
  data?: unknown;
  error?: {
    code: string;
    message: string;
    fields?: Record<string, string[]>;
    requestId?: string;
  };
}

/**
 * Creates the typed RPC caller from a client manifest. Input is validated in
 * the browser when the schema is part of the manifest; the server validates
 * again as the authority.
 */
export function createRpcClient<TActions extends object = Record<string, Action<any, any>>>(
  manifest: ClientManifest,
  options: RpcClientOptions = {},
): RpcClient<TActions> {
  const fetchImpl = options.fetch ?? globalThis.fetch;
  const endpoint = (options.endpoint ?? '/_quoravel/rpc').replace(/\/$/, '');
  const client = Object.create(null) as Record<string, (input: unknown) => Promise<unknown>>;

  for (const [name, meta] of Object.entries(manifest)) {
    client[name] = async (input: unknown): Promise<unknown> => {
      let payloadInput = input;

      if (meta.input) {
        const parsed = meta.input.parse(input);
        if (!parsed.ok) {
          options.onValidationError?.(parsed.fields);
          throw new ActionError('VALIDATION_ERROR', 'Input tidak valid.', {
            fields: parsed.fields,
            status: 422,
          });
        }
        payloadInput = parsed.value;
      }

      const headers = new Headers({ 'content-type': 'application/json', accept: 'application/json' });
      const token = await options.csrfToken?.();
      if (token) headers.set('x-csrf-token', token);

      const response = await fetchImpl(`${endpoint}/${meta.hash}`, {
        method: 'POST',
        headers,
        credentials: options.credentials ?? 'same-origin',
        body: JSON.stringify(payloadInput ?? {}),
      });

      let payload: RpcPayload | null = null;
      try {
        payload = (await response.json()) as RpcPayload;
      } catch {
        payload = null;
      }

      if (!response.ok || payload?.ok !== true) {
        const error = payload?.error;
        if (error?.fields) options.onValidationError?.(error.fields);
        throw new ActionError(error?.code ?? 'INTERNAL_ERROR', error?.message ?? `RPC gagal (${response.status}).`, {
          ...(error?.fields ? { fields: error.fields } : {}),
          ...(error?.requestId ? { requestId: error.requestId } : {}),
          status: response.status,
        });
      }

      return payload.data;
    };
  }

  return client as unknown as RpcClient<TActions>;
}
