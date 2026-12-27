import { describe, expect, it, vi } from 'vitest';
import { createToolRegistry, type ToolDefinition } from './index.js';
const call = (arguments_: Record<string, unknown> = {}) => ({ id: 'call-1', name: 'lookup', arguments: arguments_ });
describe('ToolRegistry', () => {
  it('rejects invalid argument types before calling the handler', async () => {
    const handler = vi.fn(() => 'ok');
    const registry = createToolRegistry([{ name: 'lookup', description: 'Lookup', parameters: { id: { type: 'number', description: 'Record id', required: true } }, handler }]);
    const result = await registry.execute(call({ id: 'bad' }));
    expect(result.ok).toBe(false); expect(result.error).toContain('id (number)'); expect(handler).not.toHaveBeenCalled();
  });
  it('rejects non-finite numbers and non-object argument payloads', async () => {
    const registry = createToolRegistry([{ name: 'lookup', description: 'Lookup', parameters: { id: { type: 'number', description: 'ID' } }, handler: () => 'ok' }]);
    expect((await registry.execute(call({ id: Number.NaN }))).ok).toBe(false);
    expect((await registry.execute({ ...call(), arguments: null as never })).error).toBe('Argumen tool harus berupa objek.');
  });
  it('isolates registered definitions from caller mutation', async () => {
    const definition: ToolDefinition = { name: 'lookup', description: 'Lookup', parameters: { id: { type: 'number', description: 'ID', required: true } }, handler: ({ id }) => id };
    const registry = createToolRegistry([definition]);
    definition.parameters.id!.type = 'string';
    const exposed = registry.get('lookup'); if (exposed) exposed.parameters.id!.type = 'boolean';
    const result = await registry.execute(call({ id: 42 }));
    expect(result.ok).toBe(true); expect(result.output).toBe(42);
  });
  it('rejects invalid definitions and timeout configuration', () => {
    const registry = createToolRegistry();
    expect(() => registry.register({ name: 'bad', description: 'Bad', parameters: { value: { type: 'date' as never, description: 'Date' } }, handler: () => null })).toThrow('tidak didukung');
    expect(() => createToolRegistry([], { timeoutMs: -1 })).toThrow('non-negatif');
  });
  it('denies unauthorized calls and audits the denial', async () => {
    const handler = vi.fn(() => 'secret'); const audit = vi.fn();
    const registry = createToolRegistry([{ name: 'lookup', description: 'Protected', permissions: ['records:read'], parameters: {}, handler }], {
      authorize: () => false, audit,
    });
    const result = await registry.execute(call());
    expect(result.status).toBe('denied'); expect(handler).not.toHaveBeenCalled();
    expect(audit).toHaveBeenCalledWith(expect.objectContaining({ status: 'denied', name: 'lookup' }));
  });
  it('passes AbortSignal and enforces timeout', async () => {
    const handler = vi.fn((_args, context) => new Promise((resolve) => {
      context!.signal.addEventListener('abort', () => resolve('stopped'), { once: true });
    }));
    const registry = createToolRegistry([{ name: 'lookup', description: 'Slow', parameters: {}, handler }], { timeoutMs: 5 });
    const result = await registry.execute(call());
    expect(result.status).toBe('timed_out'); expect(result.error).toContain('5 ms');
    expect(handler.mock.calls[0]?.[1]?.signal.aborted).toBe(true);
  });
  it('supports caller cancellation', async () => {
    const controller = new AbortController();
    const registry = createToolRegistry([{ name: 'lookup', description: 'Cancelable', parameters: {}, handler: (_args, context) =>
      new Promise((resolve) => { context!.signal.addEventListener('abort', () => resolve(null), { once: true }); controller.abort(); }),
    }]);
    expect((await registry.execute(call(), { signal: controller.signal })).status).toBe('aborted');
  });
  it('audits successful and failed executions', async () => {
    const audit = vi.fn();
    const registry = createToolRegistry([
      { name: 'lookup', description: 'Lookup', parameters: {}, handler: () => 'ok' },
      { name: 'explode', description: 'Explode', parameters: {}, handler: () => { throw new Error('boom'); } },
    ], { audit });
    expect((await registry.execute(call())).status).toBe('succeeded');
    expect((await registry.execute({ ...call(), name: 'explode' })).status).toBe('failed');
    expect(audit).toHaveBeenCalledTimes(2);
    expect(audit.mock.calls.map(([event]) => event.status)).toEqual(['succeeded', 'failed']);
  });
  it('unregisters tools from discovery and future execution', async () => {
    const registry = createToolRegistry([{ name: 'lookup', description: 'Lookup', parameters: {}, handler: () => 'ok' }]);
    expect(registry.has('lookup')).toBe(true); expect(registry.unregister('lookup')).toBe(true);
    expect(registry.unregister('lookup')).toBe(false); expect(registry.specs()).toHaveLength(0);
    expect((await registry.execute(call())).ok).toBe(false);
  });
  it('does not let audit failures mask tool results', async () => {
    const registry = createToolRegistry([{ name: 'lookup', description: 'Lookup', parameters: {}, handler: () => 'ok' }], {
      audit: () => { throw new Error('audit offline'); },
    });
    expect((await registry.execute(call())).output).toBe('ok');
  });
});
