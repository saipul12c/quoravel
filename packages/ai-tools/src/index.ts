/**
 * @quoravel/ai-tools
 * Tool registry with validation, permissions, cancellation, timeout, audit, and removal.
 */
export type JsonSchemaType = 'string' | 'number' | 'boolean' | 'object' | 'array';
export interface ToolParameter { type: JsonSchemaType; description: string; required?: boolean; }
export interface ToolExecutionContext { readonly signal: AbortSignal; readonly callId: string; }
export type ToolHandler = (args: Readonly<Record<string, unknown>>, context?: ToolExecutionContext) => unknown | Promise<unknown>;
export interface ToolDefinition {
  name: string; description: string; parameters: Record<string, ToolParameter>;
  permissions?: readonly string[]; timeoutMs?: number; handler: ToolHandler;
}
export interface ToolCall { id: string; name: string; arguments: Record<string, unknown>; }
export type ToolExecutionStatus = 'succeeded' | 'failed' | 'denied' | 'timed_out' | 'aborted';
export interface ToolResult {
  callId: string; name: string; ok: boolean; output: unknown; error: string | null;
  durationMs: number; status: ToolExecutionStatus;
}
export interface ToolSpec {
  name: string; description: string;
  parameters: { type: 'object'; properties: Record<string, { type: JsonSchemaType; description: string }>; required: string[] };
}
export interface ToolAuditEvent {
  callId: string; name: string; status: ToolExecutionStatus; durationMs: number; error: string | null;
}
export interface ToolRegistryOptions {
  timeoutMs?: number;
  authorize?: (tool: Readonly<ToolDefinition>, call: Readonly<ToolCall>) => boolean | Promise<boolean>;
  audit?: (event: Readonly<ToolAuditEvent>) => void | Promise<void>;
}
export interface ToolExecuteOptions { signal?: AbortSignal; timeoutMs?: number; }

const parameterTypes = new Set<JsonSchemaType>(['string', 'number', 'boolean', 'object', 'array']);
function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}
function cloneDefinition(tool: ToolDefinition): ToolDefinition {
  return {
    name: tool.name, description: tool.description,
    parameters: Object.fromEntries(Object.entries(tool.parameters).map(([key, parameter]) => [key, { ...parameter }])),
    ...(tool.permissions ? { permissions: [...tool.permissions] } : {}),
    ...(tool.timeoutMs !== undefined ? { timeoutMs: tool.timeoutMs } : {}),
    handler: tool.handler,
  };
}
function validateTimeout(timeoutMs: number, label: string): void {
  if (!Number.isFinite(timeoutMs) || timeoutMs < 0) throw new RangeError(label + ' harus berupa angka finite non-negatif.');
}
function validateDefinition(tool: ToolDefinition): void {
  if (!tool || typeof tool !== 'object') throw new Error('Definisi tool harus berupa objek.');
  if (typeof tool.name !== 'string' || !/^[\w-]+$/.test(tool.name)) throw new Error('Nama tool "' + String(tool.name) + '" tidak valid.');
  if (typeof tool.description !== 'string' || !tool.description.trim()) throw new Error('Deskripsi tool "' + tool.name + '" wajib diisi.');
  if (typeof tool.handler !== 'function') throw new Error('Handler tool "' + tool.name + '" wajib berupa fungsi.');
  if (!isRecord(tool.parameters)) throw new Error('Parameter tool "' + tool.name + '" harus berupa objek.');
  if (tool.timeoutMs !== undefined) validateTimeout(tool.timeoutMs, 'Timeout tool');
  if (tool.permissions !== undefined && (!Array.isArray(tool.permissions) ||
    tool.permissions.some((item) => typeof item !== 'string' || !item.trim()))) {
    throw new Error('Permission tool "' + tool.name + '" harus berupa daftar string non-kosong.');
  }
  for (const [key, parameter] of Object.entries(tool.parameters)) {
    if (!key.trim() || !isRecord(parameter)) throw new Error('Definisi parameter "' + key + '" pada tool "' + tool.name + '" tidak valid.');
    if (!parameterTypes.has(parameter.type as JsonSchemaType)) throw new Error('Tipe parameter "' + key + '" pada tool "' + tool.name + '" tidak didukung.');
    if (typeof parameter.description !== 'string' || !parameter.description.trim()) throw new Error('Deskripsi parameter "' + key + '" pada tool "' + tool.name + '" wajib diisi.');
    if (parameter.required !== undefined && typeof parameter.required !== 'boolean') throw new Error('Status required parameter "' + key + '" harus boolean.');
  }
}
function matchesType(value: unknown, type: JsonSchemaType): boolean {
  switch (type) {
    case 'string': return typeof value === 'string';
    case 'number': return typeof value === 'number' && Number.isFinite(value);
    case 'boolean': return typeof value === 'boolean';
    case 'object': return isRecord(value);
    case 'array': return Array.isArray(value);
  }
}
export class ToolRegistry {
  private readonly tools = new Map<string, ToolDefinition>();
  private readonly timeoutMs: number;
  private readonly authorize?: ToolRegistryOptions['authorize'];
  private readonly audit?: ToolRegistryOptions['audit'];
  constructor(options: ToolRegistryOptions = {}) {
    this.timeoutMs = options.timeoutMs ?? 30_000;
    validateTimeout(this.timeoutMs, 'Timeout registry');
    this.authorize = options.authorize;
    this.audit = options.audit;
  }
  register(tool: ToolDefinition): this { validateDefinition(tool); this.tools.set(tool.name, cloneDefinition(tool)); return this; }
  /** Prevents future discovery/execution; does not interrupt calls already running. */
  unregister(name: string): boolean { return this.tools.delete(name); }
  has(name: string): boolean { return this.tools.has(name); }
  get(name: string): ToolDefinition | undefined {
    const tool = this.tools.get(name); return tool ? cloneDefinition(tool) : undefined;
  }
  list(): ToolDefinition[] { return [...this.tools.values()].map(cloneDefinition); }
  specs(): ToolSpec[] {
    return this.list().map((tool): ToolSpec => {
      const properties: ToolSpec['parameters']['properties'] = {};
      const required: string[] = [];
      for (const [key, parameter] of Object.entries(tool.parameters)) {
        properties[key] = { type: parameter.type, description: parameter.description };
        if (parameter.required === true) required.push(key);
      }
      return { name: tool.name, description: tool.description, parameters: { type: 'object', properties, required } };
    });
  }
  private async finish(result: ToolResult, startedAt: number): Promise<ToolResult> {
    result.durationMs = Date.now() - startedAt;
    try {
      await this.audit?.({ callId: result.callId, name: result.name, status: result.status, durationMs: result.durationMs, error: result.error });
    } catch { /* Audit sinks are observers and must not mask tool execution. */ }
    return result;
  }
  async execute(call: ToolCall, options: ToolExecuteOptions = {}): Promise<ToolResult> {
    const startedAt = Date.now();
    const fail = (status: ToolExecutionStatus, error: string): ToolResult => ({
      callId: typeof call?.id === 'string' ? call.id : '',
      name: typeof call?.name === 'string' ? call.name : '',
      ok: false, output: null, error, durationMs: Date.now() - startedAt, status,
    });
    if (!call || typeof call.id !== 'string' || !call.id.trim() || typeof call.name !== 'string' || !call.name.trim()) {
      return this.finish(fail('failed', 'Identitas pemanggilan tool tidak valid.'), startedAt);
    }
    const tool = this.tools.get(call.name);
    if (!tool) return this.finish(fail('failed', 'Tool "' + call.name + '" tidak terdaftar.'), startedAt);
    if (!isRecord(call.arguments)) return this.finish(fail('failed', 'Argumen tool harus berupa objek.'), startedAt);
    const missing = Object.entries(tool.parameters)
      .filter(([key, parameter]) => parameter.required === true && call.arguments[key] === undefined).map(([key]) => key);
    if (missing.length) return this.finish(fail('failed', 'Argumen wajib belum diisi: ' + missing.join(', ') + '.'), startedAt);
    const invalid = Object.entries(tool.parameters)
      .filter(([key, parameter]) => call.arguments[key] !== undefined && !matchesType(call.arguments[key], parameter.type))
      .map(([key, parameter]) => key + ' (' + parameter.type + ')');
    if (invalid.length) return this.finish(fail('failed', 'Tipe argumen tidak valid: ' + invalid.join(', ') + '.'), startedAt);
    if (options.signal?.aborted) return this.finish(fail('aborted', 'Pemanggilan tool dibatalkan sebelum eksekusi.'), startedAt);
    if (this.authorize) {
      try {
        if (!await this.authorize(cloneDefinition(tool), { ...call, arguments: { ...call.arguments } })) {
          return this.finish(fail('denied', 'Izin untuk menjalankan tool "' + tool.name + '" ditolak.'), startedAt);
        }
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        return this.finish(fail('denied', 'Pemeriksaan izin gagal: ' + message), startedAt);
      }
    }
    const timeoutMs = options.timeoutMs ?? tool.timeoutMs ?? this.timeoutMs;
    validateTimeout(timeoutMs, 'Timeout eksekusi');
    const controller = new AbortController();
    const onAbort = (): void => controller.abort(options.signal?.reason);
    options.signal?.addEventListener('abort', onAbort, { once: true });
    let timer: ReturnType<typeof setTimeout> | undefined;
    let rejectAbort!: (reason: Error) => void;
    const aborted = new Promise<never>((_, reject) => { rejectAbort = reject; });
    const onControllerAbort = (): void => rejectAbort(new Error('Pemanggilan tool dibatalkan.'));
    controller.signal.addEventListener('abort', onControllerAbort, { once: true });
    if (timeoutMs > 0) timer = setTimeout(() => controller.abort(new Error('timeout')), timeoutMs);
    try {
      const execution = Promise.resolve().then(() => tool.handler(
        { ...call.arguments }, { signal: controller.signal, callId: call.id },
      ));
      const output = await Promise.race([execution, aborted]);
      return this.finish({
        callId: call.id, name: call.name, ok: true, output, error: null,
        durationMs: 0, status: 'succeeded',
      }, startedAt);
    } catch (error) {
      const timedOut = controller.signal.aborted &&
        controller.signal.reason instanceof Error && controller.signal.reason.message === 'timeout';
      const status: ToolExecutionStatus = timedOut ? 'timed_out' : controller.signal.aborted ? 'aborted' : 'failed';
      const message = timedOut ? 'Tool "' + tool.name + '" melewati batas waktu ' + timeoutMs + ' ms.' :
        status === 'aborted' ? 'Tool "' + tool.name + '" dibatalkan.' :
          error instanceof Error ? error.message : String(error);
      return this.finish(fail(status, message), startedAt);
    } finally {
      if (timer !== undefined) clearTimeout(timer);
      options.signal?.removeEventListener('abort', onAbort);
      controller.signal.removeEventListener('abort', onControllerAbort);
    }
  }
}
export function defineTool(tool: ToolDefinition): ToolDefinition { return tool; }
export function createToolRegistry(tools: readonly ToolDefinition[] = [], options: ToolRegistryOptions = {}): ToolRegistry {
  const registry = new ToolRegistry(options);
  for (const tool of tools) registry.register(tool);
  return registry;
}
