/**
 * @quoravel/ai-tools
 *
 * Tool definitions for function calling: describe a tool to a model, then
 * execute its handler with validated arguments and a structured result.
 */

export type JsonSchemaType = 'string' | 'number' | 'boolean' | 'object' | 'array';

export interface ToolParameter {
  type: JsonSchemaType;
  description: string;
  required?: boolean;
}

export type ToolHandler = (args: Readonly<Record<string, unknown>>) => unknown | Promise<unknown>;

export interface ToolDefinition {
  name: string;
  description: string;
  parameters: Record<string, ToolParameter>;
  handler: ToolHandler;
}

export interface ToolCall {
  id: string;
  name: string;
  arguments: Record<string, unknown>;
}

export interface ToolResult {
  callId: string;
  name: string;
  ok: boolean;
  output: unknown;
  error: string | null;
  durationMs: number;
}

/** JSON-schema-like description sent to a model. */
export interface ToolSpec {
  name: string;
  description: string;
  parameters: {
    type: 'object';
    properties: Record<string, { type: JsonSchemaType; description: string }>;
    required: string[];
  };
}

const parameterTypes = new Set<JsonSchemaType>(['string', 'number', 'boolean', 'object', 'array']);

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function cloneDefinition(tool: ToolDefinition): ToolDefinition {
  return {
    name: tool.name,
    description: tool.description,
    parameters: Object.fromEntries(
      Object.entries(tool.parameters).map(([key, parameter]) => [key, { ...parameter }]),
    ),
    handler: tool.handler,
  };
}

function validateDefinition(tool: ToolDefinition): void {
  if (!tool || typeof tool !== 'object') throw new Error('Definisi tool harus berupa objek.');
  if (typeof tool.name !== 'string' || !/^[\w-]+$/.test(tool.name)) {
    throw new Error(`Nama tool "${String(tool.name)}" tidak valid.`);
  }
  if (typeof tool.description !== 'string' || !tool.description.trim()) {
    throw new Error(`Deskripsi tool "${tool.name}" wajib diisi.`);
  }
  if (typeof tool.handler !== 'function') {
    throw new Error(`Handler tool "${tool.name}" wajib berupa fungsi.`);
  }
  if (!isRecord(tool.parameters)) {
    throw new Error(`Parameter tool "${tool.name}" harus berupa objek.`);
  }
  for (const [key, parameter] of Object.entries(tool.parameters)) {
    if (!key.trim() || !isRecord(parameter)) {
      throw new Error(`Definisi parameter "${key}" pada tool "${tool.name}" tidak valid.`);
    }
    if (!parameterTypes.has(parameter.type as JsonSchemaType)) {
      throw new Error(`Tipe parameter "${key}" pada tool "${tool.name}" tidak didukung.`);
    }
    if (typeof parameter.description !== 'string' || !parameter.description.trim()) {
      throw new Error(`Deskripsi parameter "${key}" pada tool "${tool.name}" wajib diisi.`);
    }
    if (parameter.required !== undefined && typeof parameter.required !== 'boolean') {
      throw new Error(`Status required parameter "${key}" harus boolean.`);
    }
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

  register(tool: ToolDefinition): this {
    validateDefinition(tool);
    this.tools.set(tool.name, cloneDefinition(tool));
    return this;
  }

  get(name: string): ToolDefinition | undefined {
    const tool = this.tools.get(name);
    return tool ? cloneDefinition(tool) : undefined;
  }

  list(): ToolDefinition[] {
    return [...this.tools.values()].map(cloneDefinition);
  }

  specs(): ToolSpec[] {
    return this.list().map((tool): ToolSpec => {
      const properties: ToolSpec['parameters']['properties'] = {};
      const required: string[] = [];
      for (const [key, parameter] of Object.entries(tool.parameters)) {
        properties[key] = { type: parameter.type, description: parameter.description };
        if (parameter.required === true) required.push(key);
      }
      return {
        name: tool.name,
        description: tool.description,
        parameters: { type: 'object', properties, required },
      };
    });
  }

  async execute(call: ToolCall): Promise<ToolResult> {
    const startedAt = Date.now();
    const tool = this.tools.get(call.name);
    if (!tool) {
      return {
        callId: call.id,
        name: call.name,
        ok: false,
        output: null,
        error: `Tool "${call.name}" tidak terdaftar.`,
        durationMs: 0,
      };
    }

    if (!isRecord(call.arguments)) {
      return {
        callId: call.id, name: call.name, ok: false, output: null,
        error: 'Argumen tool harus berupa objek.', durationMs: Date.now() - startedAt,
      };
    }

    const missing = Object.entries(tool.parameters)
      .filter(([key, parameter]) => parameter.required === true && call.arguments[key] === undefined)
      .map(([key]) => key);
    if (missing.length > 0) {
      return {
        callId: call.id,
        name: call.name,
        ok: false,
        output: null,
        error: `Argumen wajib belum diisi: ${missing.join(', ')}.`,
        durationMs: Date.now() - startedAt,
      };
    }

    const invalid = Object.entries(tool.parameters)
      .filter(([key, parameter]) => call.arguments[key] !== undefined &&
        !matchesType(call.arguments[key], parameter.type))
      .map(([key, parameter]) => key + ' (' + parameter.type + ')');
    if (invalid.length > 0) {
      return {
        callId: call.id, name: call.name, ok: false, output: null,
        error: `Tipe argumen tidak valid: ${invalid.join(', ')}.`,
        durationMs: Date.now() - startedAt,
      };
    }

    try {
      const output = await tool.handler({ ...call.arguments });
      return { callId: call.id, name: call.name, ok: true, output, error: null, durationMs: Date.now() - startedAt };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      return { callId: call.id, name: call.name, ok: false, output: null, error: message, durationMs: Date.now() - startedAt };
    }
  }
}

/** Helper identitas agar definisi tool tetap ter-type saat ditulis inline. */
export function defineTool(tool: ToolDefinition): ToolDefinition {
  return tool;
}

export function createToolRegistry(tools: readonly ToolDefinition[] = []): ToolRegistry {
  const registry = new ToolRegistry();
  for (const tool of tools) registry.register(tool);
  return registry;
}
