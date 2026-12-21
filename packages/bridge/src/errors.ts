export interface ActionErrorOptions {
  fields?: Record<string, string[]>;
  requestId?: string;
  status?: number;
}

/** Error raised by the RPC client with the structured server envelope. */
export class ActionError extends Error {
  readonly code: string;
  readonly fields: Record<string, string[]> | undefined;
  readonly requestId: string | undefined;
  readonly status: number;

  constructor(code: string, message: string, options: ActionErrorOptions = {}) {
    super(message);
    this.name = 'ActionError';
    this.code = code;
    this.fields = options.fields;
    this.requestId = options.requestId;
    this.status = options.status ?? 500;
  }
}
