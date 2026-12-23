import { describe, expect, it, vi } from 'vitest';
import { createToolRegistry, type ToolDefinition } from './index.js';

describe('ToolRegistry', () => {
  it('rejects arguments that do not match declared parameter types', async () => {
    const handler = vi.fn(() => 'ok');
    const registry = createToolRegistry([{
      name: 'lookup',
      description: 'Look up a record',
      parameters: { id: { type: 'number', description: 'Record id', required: true } },
      handler,
    }]);

    const result = await registry.execute({ id: 'call-1', name: 'lookup', arguments: { id: 'not-a-number' } });
    expect(result.ok).toBe(false);
    expect(result.error).toContain('id (number)');
    expect(handler).not.toHaveBeenCalled();
  });

  it('rejects non-finite numbers and non-object argument payloads', async () => {
    const registry = createToolRegistry([{
      name: 'lookup',
      description: 'Look up a record',
      parameters: { id: { type: 'number', description: 'Record id' } },
      handler: () => 'ok',
    }]);

    expect((await registry.execute({ id: '1', name: 'lookup', arguments: { id: Number.NaN } })).ok).toBe(false);
    expect((await registry.execute({ id: '2', name: 'lookup', arguments: null as never })).error)
      .toBe('Argumen tool harus berupa objek.');
  });

  it('keeps registered parameter definitions isolated from caller mutation', async () => {
    const definition: ToolDefinition = {
      name: 'lookup',
      description: 'Look up a record',
      parameters: { id: { type: 'number', description: 'Record id', required: true } },
      handler: ({ id }) => id,
    };
    const registry = createToolRegistry([definition]);

    definition.parameters.id!.type = 'string';
    const exposed = registry.get('lookup');
    if (exposed) exposed.parameters.id!.type = 'boolean';

    const result = await registry.execute({ id: '3', name: 'lookup', arguments: { id: 42 } });
    expect(result.ok).toBe(true);
    expect(result.output).toBe(42);
  });

  it('rejects invalid tool definitions at registration time', () => {
    const registry = createToolRegistry();
    expect(() => registry.register({
      name: 'bad',
      description: 'Bad tool',
      parameters: { value: { type: 'date' as never, description: 'Date' } },
      handler: () => null,
    })).toThrow('tidak didukung');
  });
});
