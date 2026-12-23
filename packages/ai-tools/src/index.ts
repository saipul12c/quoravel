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

export class ToolRegistry {
  private readonly tools = new Map<string, ToolDefinition>();

  register(tool: ToolDefinition): this {
    if (!/^[\w-]+$/.test(tool.name)) throw new Error(`Nama tool "${tool.name}" tidak valid.`);
    this.tools.set(tool.name, tool);
    return this;
  }

  get(name: string): ToolDefinition | undefined {
    return this.tools.get(name);
  }

  list(): ToolDefinition[] {
    return [...this.tools.values()];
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
    try {
      const output = await tool.handler(call.arguments);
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
