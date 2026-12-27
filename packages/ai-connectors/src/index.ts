/**
 * @quoravel/ai-connectors
 *
 * Provider-agnostic contracts and lifecycle for external AI data sources.
 * This package does not perform network access or execute connector code itself.
 */

export const CONNECTOR_CAPABILITIES = ['documents', 'search', 'watch'] as const;
export type ConnectorCapability = (typeof CONNECTOR_CAPABILITIES)[number];

export interface ConnectorDefinition {
  readonly id: string;
  readonly name: string;
  readonly version: string;
  readonly description?: string;
  readonly capabilities: readonly ConnectorCapability[];
}

export type ConnectorStatus = 'disconnected' | 'connecting' | 'connected' | 'disconnecting';

export interface ConnectorHealth {
  readonly healthy: boolean;
  readonly message?: string;
  readonly checkedAt?: number;
}

export interface ConnectorDocument {
  readonly id: string;
  readonly content: string;
  readonly source?: string;
  readonly mimeType?: string;
  readonly metadata?: Readonly<Record<string, unknown>>;
}

export interface ConnectorPage {
  readonly items: readonly ConnectorDocument[];
  readonly nextCursor?: string;
}

export interface ListDocumentsOptions {
  readonly cursor?: string;
  readonly limit?: number;
  readonly signal?: AbortSignal;
}

export interface AIConnector {
  readonly definition: ConnectorDefinition;
  connect(config: Readonly<Record<string, unknown>>, signal?: AbortSignal): Promise<void>;
  disconnect(signal?: AbortSignal): Promise<void>;
  health(signal?: AbortSignal): Promise<ConnectorHealth>;
  listDocuments?(options?: ListDocumentsOptions): Promise<ConnectorPage>;
  getDocument?(id: string, signal?: AbortSignal): Promise<ConnectorDocument | undefined>;
}

export interface ConnectorStatusInfo {
  readonly id: string;
  readonly status: ConnectorStatus;
}

interface RegistryEntry {
  readonly connector: AIConnector;
  readonly definition: ConnectorDefinition;
}

interface ManagedEntry {
  status: ConnectorStatus;
  operation: Promise<void> | undefined;
}

function validateDefinition(definition: ConnectorDefinition): ConnectorDefinition {
  if (!definition || typeof definition !== 'object') throw new TypeError('Definisi connector tidak valid.');
  for (const [field, value] of Object.entries({
    id: definition.id, name: definition.name, version: definition.version,
  })) {
    if (typeof value !== 'string' || !value.trim() || value !== value.trim()) {
      throw new TypeError(`Field connector ${field} harus berupa string yang tidak kosong dan tanpa spasi tepi.`);
    }
  }
  if (!Array.isArray(definition.capabilities) || definition.capabilities.length === 0) {
    throw new TypeError('Connector harus mendeklarasikan minimal satu capability.');
  }
  const capabilities = [...definition.capabilities];
  if (new Set(capabilities).size !== capabilities.length ||
      capabilities.some((item) => !(CONNECTOR_CAPABILITIES as readonly string[]).includes(item))) {
    throw new TypeError('Capability connector tidak valid atau duplikat.');
  }
  if (definition.description !== undefined && typeof definition.description !== 'string') {
    throw new TypeError('Deskripsi connector harus berupa string.');
  }
  return Object.freeze({
    id: definition.id,
    name: definition.name,
    version: definition.version,
    ...(definition.description === undefined ? {} : { description: definition.description }),
    capabilities: Object.freeze(capabilities),
  });
}

function validateDocument(document: ConnectorDocument, connectorId: string): ConnectorDocument {
  if (!document || typeof document !== 'object' ||
      typeof document.id !== 'string' || !document.id.trim() ||
      typeof document.content !== 'string') {
    throw new TypeError(`Connector "${connectorId}" mengembalikan dokumen yang tidak valid.`);
  }
  return document;
}

function throwIfAborted(signal?: AbortSignal): void {
  if (signal?.aborted) {
    const error = new Error('Operasi connector dibatalkan.');
    error.name = 'AbortError';
    throw error;
  }
}

export class ConnectorRegistry {
  private readonly entries = new Map<string, RegistryEntry>();

  register(connector: AIConnector): this {
    if (!connector || typeof connector !== 'object') throw new TypeError('Connector tidak valid.');
    const definition = validateDefinition(connector.definition);
    if (this.entries.has(definition.id)) throw new Error(`Connector "${definition.id}" sudah terdaftar.`);
    for (const method of ['connect', 'disconnect', 'health'] as const) {
      if (typeof connector[method] !== 'function') throw new TypeError(`Connector "${definition.id}" tidak memiliki method ${method}().`);
    }
    if (connector.listDocuments !== undefined && typeof connector.listDocuments !== 'function') {
      throw new TypeError('listDocuments harus berupa function jika disediakan.');
    }
    if (connector.getDocument !== undefined && typeof connector.getDocument !== 'function') {
      throw new TypeError('getDocument harus berupa function jika disediakan.');
    }
    this.entries.set(definition.id, { connector, definition });
    return this;
  }

  unregister(id: string): boolean {
    return this.entries.delete(id);
  }

  has(id: string): boolean {
    return this.entries.has(id);
  }

  get(id: string): AIConnector | undefined {
    return this.entries.get(id)?.connector;
  }

  require(id: string): AIConnector {
    const connector = this.get(id);
    if (!connector) throw new Error(`Connector "${id}" tidak ditemukan.`);
    return connector;
  }

  supports(id: string, capability: ConnectorCapability): boolean {
    return this.entries.get(id)?.definition.capabilities.includes(capability) ?? false;
  }

  list(): ConnectorDefinition[] {
    return [...this.entries.values()].map(({ definition }) => ({
      ...definition,
      capabilities: [...definition.capabilities],
    }));
  }
}

export class ConnectorManager {
  private readonly states = new Map<string, ManagedEntry>();

  constructor(private readonly registry: ConnectorRegistry) {}

  status(id: string): ConnectorStatusInfo | undefined {
    if (!this.registry.has(id)) return undefined;
    return { id, status: this.states.get(id)?.status ?? 'disconnected' };
  }

  list(): ConnectorStatusInfo[] {
    return this.registry.list().map(({ id }) => this.status(id)!);
  }

  async connect(id: string, config: Readonly<Record<string, unknown>> = {}, signal?: AbortSignal): Promise<boolean> {
    const connector = this.registry.require(id);
    const state = this.stateFor(id);
    if (state.status === 'connected') return false;
    if (state.status === 'connecting' && state.operation) {
      await state.operation;
      return false;
    }
    if (state.status === 'disconnecting') throw new Error(`Connector "${id}" sedang diputus.`);
    if (!config || typeof config !== 'object' || Array.isArray(config)) throw new TypeError('Config connector harus berupa object.');
    throwIfAborted(signal);
    state.status = 'connecting';
    const operation = (async () => {
      let connected = false;
      try {
        await connector.connect(config, signal);
        connected = true;
        throwIfAborted(signal);
        state.status = 'connected';
      } catch (error) {
        if (connected) {
          try { await connector.disconnect(); } catch { /* Preserve the original connect/cancellation error. */ }
        }
        state.status = 'disconnected';
        throw error;
      }
    })();
    state.operation = operation;
    try {
      await operation;
      return true;
    } finally {
      if (state.operation === operation) state.operation = undefined;
    }
  }

  async disconnect(id: string, signal?: AbortSignal): Promise<boolean> {
    const connector = this.registry.require(id);
    const state = this.stateFor(id);
    if (state.status === 'disconnected') return false;
    if (state.status === 'connecting' && state.operation) await state.operation;
    if (this.states.get(id)?.status === 'disconnected') return false;
    if (state.status === 'disconnecting' && state.operation) {
      await state.operation;
      return false;
    }
    throwIfAborted(signal);
    state.status = 'disconnecting';
    const operation = (async () => {
      try {
        await connector.disconnect(signal);
        state.status = 'disconnected';
      } catch (error) {
        state.status = 'connected';
        throw error;
      }
    })();
    state.operation = operation;
    try {
      await operation;
      return true;
    } finally {
      if (state.operation === operation) state.operation = undefined;
    }
  }

  async disconnectAll(signal?: AbortSignal): Promise<number> {
    const ids = this.registry.list().map(({ id }) => id).reverse();
    let disconnected = 0;
    const errors: unknown[] = [];
    for (const id of ids) {
      try {
        if (await this.disconnect(id, signal)) disconnected += 1;
      } catch (error) {
        errors.push(error);
      }
    }
    if (errors.length) throw new AggregateError(errors, 'Satu atau lebih connector gagal diputus.');
    return disconnected;
  }

  async health(id: string, signal?: AbortSignal): Promise<ConnectorHealth> {
    const connector = this.requireConnected(id);
    throwIfAborted(signal);
    const result = await connector.health(signal);
    if (!result || typeof result.healthy !== 'boolean') {
      throw new TypeError(`Connector "${id}" mengembalikan health result yang tidak valid.`);
    }
    return { ...result };
  }

  async listDocuments(id: string, options: ListDocumentsOptions = {}): Promise<ConnectorPage> {
    const connector = this.requireConnected(id);
    if (!connector.listDocuments) throw new Error(`Connector "${id}" tidak mendukung listDocuments().`);
    const limit = options.limit ?? 100;
    if (!Number.isSafeInteger(limit) || limit < 1 || limit > 1_000) {
      throw new RangeError('Limit dokumen harus berupa bilangan bulat antara 1 dan 1000.');
    }
    throwIfAborted(options.signal);
    const page = await connector.listDocuments({ ...options, limit });
    if (!page || !Array.isArray(page.items)) throw new TypeError(`Connector "${id}" mengembalikan halaman dokumen yang tidak valid.`);
    const items = page.items.map((document) => validateDocument(document, id));
    if (page.nextCursor !== undefined && typeof page.nextCursor !== 'string') {
      throw new TypeError('nextCursor connector harus berupa string.');
    }
    return { items, ...(page.nextCursor === undefined ? {} : { nextCursor: page.nextCursor }) };
  }

  async getDocument(id: string, documentId: string, signal?: AbortSignal): Promise<ConnectorDocument | undefined> {
    const connector = this.requireConnected(id);
    if (!connector.getDocument) throw new Error(`Connector "${id}" tidak mendukung getDocument().`);
    if (typeof documentId !== 'string' || !documentId.trim()) throw new TypeError('ID dokumen tidak boleh kosong.');
    throwIfAborted(signal);
    const document = await connector.getDocument(documentId, signal);
    return document === undefined ? undefined : validateDocument(document, id);
  }

  private stateFor(id: string): ManagedEntry {
    let state = this.states.get(id);
    if (!state) {
      state = { status: 'disconnected', operation: undefined };
      this.states.set(id, state);
    }
    return state;
  }

  private requireConnected(id: string): AIConnector {
    const connector = this.registry.require(id);
    if (this.states.get(id)?.status !== 'connected') {
      throw new Error(`Connector "${id}" belum terhubung.`);
    }
    return connector;
  }
}

export function createConnectorRegistry(): ConnectorRegistry {
  return new ConnectorRegistry();
}

export function createConnectorManager(registry: ConnectorRegistry): ConnectorManager {
  return new ConnectorManager(registry);
}
