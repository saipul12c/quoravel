import { describe, expect, it, vi } from 'vitest';
import {
  ConnectorManager,
  ConnectorRegistry,
  createConnectorManager,
  createConnectorRegistry,
  type AIConnector,
} from './index.js';

function createConnector(overrides: Partial<AIConnector> = {}) {
  const connector: AIConnector = {
    definition: {
      id: 'docs',
      name: 'Documents',
      version: '1.0.0',
      capabilities: ['documents', 'search'],
    },
    connect: vi.fn(async () => undefined),
    disconnect: vi.fn(async () => undefined),
    health: vi.fn(async () => ({ healthy: true })),
    listDocuments: vi.fn(async () => ({
      items: [{ id: 'doc-1', content: 'hello', source: 'fixture' }],
      nextCursor: 'next',
    })),
    getDocument: vi.fn(async (id: string) => ({ id, content: 'hello' })),
    ...overrides,
  };
  return connector;
}

describe('ConnectorRegistry', () => {
  it('registers, discovers, filters capabilities and unregisters connectors', () => {
    const connector = createConnector();
    const registry = createConnectorRegistry().register(connector);
    expect(registry.has('docs')).toBe(true);
    expect(registry.supports('docs', 'documents')).toBe(true);
    expect(registry.supports('docs', 'watch')).toBe(false);
    expect(registry.list()[0]?.capabilities).toEqual(['documents', 'search']);
    expect(() => registry.register(connector)).toThrow(/sudah terdaftar/);
    expect(registry.unregister('docs')).toBe(true);
    expect(registry.unregister('docs')).toBe(false);
  });

  it('rejects invalid and duplicate capability metadata', () => {
    const registry = new ConnectorRegistry();
    for (const definition of [
      { id: '', name: 'Docs', version: '1', capabilities: ['documents'] },
      { id: 'docs', name: 'Docs', version: '1', capabilities: [] },
      { id: 'docs', name: 'Docs', version: '1', capabilities: ['documents', 'documents'] },
      { id: 'docs', name: 'Docs', version: '1', capabilities: ['unknown'] },
    ]) {
      expect(() => registry.register(createConnector({ definition: definition as never }))).toThrow();
    }
  });

  it('returns defensive capability metadata', () => {
    const capabilities: ('documents' | 'search')[] = ['documents', 'search'];
    const connector = createConnector({
      definition: { id: 'docs', name: 'Docs', version: '1', capabilities },
    });
    const registry = new ConnectorRegistry().register(connector);
    capabilities.pop();
    const listed = registry.list();
    (listed[0]!.capabilities as ('documents' | 'search' | 'watch')[]).push('watch');
    expect(registry.list()[0]?.capabilities).toEqual(['documents', 'search']);
  });
});

describe('ConnectorManager', () => {
  it('manages lifecycle and exposes document operations only when connected', async () => {
    const connector = createConnector();
    const registry = new ConnectorRegistry().register(connector);
    const manager = new ConnectorManager(registry);
    await expect(manager.listDocuments('docs')).rejects.toThrow(/belum terhubung/);
    expect(await manager.connect('docs', { token: 'secret' })).toBe(true);
    expect(await manager.connect('docs')).toBe(false);
    expect(manager.status('docs')?.status).toBe('connected');
    expect(await manager.health('docs')).toEqual({ healthy: true });
    const page = await manager.listDocuments('docs', { limit: 10 });
    expect(page.items[0]?.id).toBe('doc-1');
    expect(page.nextCursor).toBe('next');
    expect((await manager.getDocument('docs', 'doc-1'))?.content).toBe('hello');
    expect(await manager.disconnect('docs')).toBe(true);
    expect(await manager.disconnect('docs')).toBe(false);
    expect(manager.status('docs')?.status).toBe('disconnected');
  });

  it('rolls back state after a failed connection and permits retry', async () => {
    const connector = createConnector({
      connect: vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce(undefined),
    });
    const manager = createConnectorManager(new ConnectorRegistry().register(connector));
    await expect(manager.connect('docs')).rejects.toThrow('offline');
    expect(manager.status('docs')?.status).toBe('disconnected');
    expect(await manager.connect('docs')).toBe(true);
  });

  it('keeps connected state when disconnect fails', async () => {
    const connector = createConnector({ disconnect: vi.fn().mockRejectedValue(new Error('busy')) });
    const manager = createConnectorManager(new ConnectorRegistry().register(connector));
    await manager.connect('docs');
    await expect(manager.disconnect('docs')).rejects.toThrow('busy');
    expect(manager.status('docs')?.status).toBe('connected');
  });

  it('forwards abort signals and rejects pre-aborted operations', async () => {
    const controller = new AbortController();
    controller.abort();
    const connector = createConnector();
    const manager = new ConnectorManager(new ConnectorRegistry().register(connector));
    await expect(manager.connect('docs', {}, controller.signal)).rejects.toMatchObject({ name: 'AbortError' });
    expect(connector.connect).not.toHaveBeenCalled();
    const active = new AbortController();
    await manager.connect('docs', {}, active.signal);
    expect(connector.connect).toHaveBeenCalledWith({}, active.signal);
  });


  it('cleans up a connection completed after its signal is aborted', async () => {
    const controller = new AbortController();
    const connector = createConnector({
      connect: vi.fn(async () => { controller.abort(); }),
    });
    const manager = new ConnectorManager(new ConnectorRegistry().register(connector));
    await expect(manager.connect('docs', {}, controller.signal)).rejects.toMatchObject({ name: 'AbortError' });
    expect(connector.disconnect).toHaveBeenCalledOnce();
    expect(manager.status('docs')?.status).toBe('disconnected');
  });

  it('rejects malformed connector config before opening a connection', async () => {
    const connector = createConnector();
    const manager = new ConnectorManager(new ConnectorRegistry().register(connector));
    await expect(manager.connect('docs', null as never)).rejects.toThrow(/Config connector/);
    expect(connector.connect).not.toHaveBeenCalled();
  });

  it('validates document pages and pagination limits', async () => {
    const connector = createConnector({
      listDocuments: vi.fn(async () => ({ items: [{ id: '', content: 'bad' }] })),
    });
    const manager = new ConnectorManager(new ConnectorRegistry().register(connector));
    await manager.connect('docs');
    await expect(manager.listDocuments('docs')).rejects.toThrow(/dokumen yang tidak valid/);
    await expect(manager.listDocuments('docs', { limit: 0 })).rejects.toThrow(RangeError);
  });

  it('disconnects all connectors and reports failures after attempting each', async () => {
    const first = createConnector({ definition: { id: 'first', name: 'First', version: '1', capabilities: ['documents'] } });
    const second = createConnector({
      definition: { id: 'second', name: 'Second', version: '1', capabilities: ['documents'] },
      disconnect: vi.fn().mockRejectedValue(new Error('still busy')),
    });
    const manager = new ConnectorManager(new ConnectorRegistry().register(first).register(second));
    await manager.connect('first');
    await manager.connect('second');
    await expect(manager.disconnectAll()).rejects.toBeInstanceOf(AggregateError);
    expect(first.disconnect).toHaveBeenCalledOnce();
    expect(manager.status('first')?.status).toBe('disconnected');
    expect(manager.status('second')?.status).toBe('connected');
  });
});
