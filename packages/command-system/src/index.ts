import { randomUUID } from 'node:crypto';
/**
 * @quoravel/command-system
 *
 * A vendor-neutral command contract, deterministic registry and guarded
 * execution lifecycle. Providers supply real handlers; the core never
 * guesses that a planned capability exists.
 */

import { verifyProviderSignature } from './provider-trust.js';
import type { ProviderSignature, ProviderTrustPolicy, ProviderVerificationResult } from './provider-trust.js';

export type JsonPrimitive = string | number | boolean | null;
export type JsonValue = JsonPrimitive | JsonValue[] | { [key: string]: JsonValue };
export type CommandRisk = 'read' | 'write' | 'destructive' | 'financial' | 'sensitive' | 'physical';
export type CommandExecutionMode = 'local' | 'remote' | 'api' | 'browser' | 'workflow' | 'device';

export interface JsonSchema {
  type: 'object' | 'array' | 'string' | 'number' | 'integer' | 'boolean' | 'null';
  description?: string;
  properties?: Record<string, JsonSchema>;
  required?: readonly string[];
  additionalProperties?: boolean;
  items?: JsonSchema;
  enum?: readonly JsonPrimitive[];
  minimum?: number;
  maximum?: number;
  minLength?: number;
  maxLength?: number;
  minItems?: number;
  maxItems?: number;
  uniqueItems?: boolean;
  pattern?: string;
}

export interface CommandManifest {
  id: string;
  name: string;
  version: string;
  description: string;
  domain: string;
  owner: string;
  aliases?: readonly string[];
  input: JsonSchema;
  output?: JsonSchema;
  scopes?: readonly string[];
  capabilities?: readonly string[];
  platforms?: readonly string[];
  mode?: CommandExecutionMode;
  risk: CommandRisk;
  timeoutMs?: number;
  approvalRequired?: boolean;
  idempotent?: boolean;
  tags?: readonly string[];
}

export interface CommandContext {
  commandId: string;
  signal: AbortSignal;
  cwd: string;
  actor?: string;
  metadata: Readonly<Record<string, unknown>>;
}

export interface CommandResult<T extends JsonValue = JsonValue> {
  ok: boolean;
  data?: T;
  message?: string;
  code?: string;
  metadata?: Record<string, JsonValue>;
}

export type CommandHandler = (
  input: Record<string, JsonValue>,
  context: CommandContext,
) => CommandResult | Promise<CommandResult>;

export interface RegisteredCommand {
  manifest: Readonly<CommandManifest>;
  handler: CommandHandler;
}

export interface RegistryOptions {
  allowUnnamespaced?: boolean;
}

export class CommandRegistryError extends Error {
  constructor(message: string, readonly code: string) {
    super(message);
    this.name = 'CommandRegistryError';
  }
}

const NAME_PATTERN = /^[a-z][a-z0-9]*(?::[a-z][a-z0-9-]*)*$/;
const ID_PATTERN = /^[a-z0-9][a-z0-9._/-]*$/;

function deepFreeze<T>(value: T): T {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    for (const child of Object.values(value as Record<string, unknown>)) deepFreeze(child);
    Object.freeze(value);
  }
  return value;
}

function cloneManifest(manifest: CommandManifest): Readonly<CommandManifest> {
  return Object.freeze({
    ...manifest,
    aliases: Object.freeze([...(manifest.aliases ?? [])]),
    scopes: Object.freeze([...(manifest.scopes ?? [])]),
    capabilities: Object.freeze([...(manifest.capabilities ?? [])]),
    platforms: Object.freeze([...(manifest.platforms ?? [])]),
    tags: Object.freeze([...(manifest.tags ?? [])]),
    input: deepFreeze(structuredClone(manifest.input)),
    ...(manifest.output ? { output: deepFreeze(structuredClone(manifest.output)) } : {}),
  });
}

function validateSchema(schema: JsonSchema, path = '$schema', ancestors = new Set<object>()): string[] {
  const errors: string[] = [];
  if (!schema || typeof schema !== 'object' || Array.isArray(schema)) return [`${path}: schema harus berupa object.`];
  if (ancestors.has(schema)) return [`${path}: schema tidak boleh memiliki referensi siklik.`];
  ancestors.add(schema);
  const types = ['object', 'array', 'string', 'number', 'integer', 'boolean', 'null'];
  if (!types.includes(schema.type)) errors.push(`${path}.type: tipe schema tidak dikenal.`);
  if (schema.enum !== undefined) {
    if (!Array.isArray(schema.enum) || schema.enum.some((item) => item !== null && !['string', 'number', 'boolean'].includes(typeof item)) || (Array.isArray(schema.enum) && schema.enum.some((item) => typeof item === 'number' && !Number.isFinite(item)))) errors.push(`${path}.enum: enum hanya boleh berisi nilai primitif JSON finite.`);
    else if (new Set(schema.enum.map((item) => JSON.stringify(item))).size !== schema.enum.length) errors.push(`${path}.enum: nilai enum tidak boleh duplikat.`);
  }
  if (schema.properties !== undefined) {
    if (schema.type !== 'object') errors.push(`${path}.properties hanya berlaku untuk object.`);
    if (!schema.properties || typeof schema.properties !== 'object' || Array.isArray(schema.properties)) errors.push(`${path}.properties harus berupa object.`);
    else for (const [key, child] of Object.entries(schema.properties)) errors.push(...validateSchema(child, `${path}.properties.${key}`, ancestors));
  }
  if (schema.required !== undefined) {
    if (!Array.isArray(schema.required) || schema.required.some((key) => typeof key !== 'string')) errors.push(`${path}.required harus berupa array string.`);
    else {
      if (new Set(schema.required).size !== schema.required.length) errors.push(`${path}.required tidak boleh duplikat.`);
      for (const key of schema.required) if (!schema.properties || !Object.prototype.hasOwnProperty.call(schema.properties, key)) errors.push(`${path}.required memuat properti yang tidak didefinisikan: ${key}.`);
    }
  }
  if (schema.additionalProperties !== undefined && typeof schema.additionalProperties !== 'boolean') errors.push(`${path}.additionalProperties harus boolean.`);
  if (schema.uniqueItems !== undefined && typeof schema.uniqueItems !== 'boolean') errors.push(`${path}.uniqueItems harus boolean.`);
  if (schema.description !== undefined && (typeof schema.description !== 'string' || schema.description.length > 2_000)) errors.push(`${path}.description harus string maksimal 2000 karakter.`);
  if (schema.items !== undefined) { if (schema.type !== 'array') errors.push(`${path}.items hanya berlaku untuk array.`); errors.push(...validateSchema(schema.items, `${path}.items`, ancestors)); }
  const bounds = ['minimum', 'maximum', 'minLength', 'maxLength', 'minItems', 'maxItems'] as const;
  for (const key of bounds) { const value = schema[key]; if (value !== undefined && (typeof value !== 'number' || !Number.isFinite(value) || ((key.endsWith('Length') || key.endsWith('Items')) && (!Number.isInteger(value) || value < 0)))) errors.push(`${path}.${key}: batas schema tidak valid.`); }
  if (schema.minimum !== undefined && schema.maximum !== undefined && schema.minimum > schema.maximum) errors.push(`${path}: minimum tidak boleh melebihi maximum.`);
  if (schema.minLength !== undefined && schema.maxLength !== undefined && schema.minLength > schema.maxLength) errors.push(`${path}: minLength tidak boleh melebihi maxLength.`);
  if (schema.minItems !== undefined && schema.maxItems !== undefined && schema.minItems > schema.maxItems) errors.push(`${path}: minItems tidak boleh melebihi maxItems.`);
  if (schema.pattern !== undefined) { if (schema.type !== 'string') errors.push(`${path}.pattern hanya berlaku untuk string.`); if (typeof schema.pattern !== 'string' || schema.pattern.length > 512) errors.push(`${path}.pattern harus berupa regex maksimal 512 karakter.`); else { try { new RegExp(schema.pattern); } catch { errors.push(`${path}.pattern bukan regex yang valid.`); } } }
  ancestors.delete(schema);
  return errors;
}

export function validateManifest(manifest: CommandManifest): string[] {
  const errors: string[] = [];
  if (!manifest || typeof manifest !== 'object' || Array.isArray(manifest)) return ['Manifest harus berupa object.'];
  const value = manifest as unknown as Record<string, unknown>;
  const requiredText = ['id', 'name', 'version', 'description', 'domain', 'owner'] as const;
  for (const key of requiredText) {
    const entry = value[key];
    if (typeof entry !== 'string' || !entry.trim()) errors.push(`${key} wajib berupa string yang tidak kosong.`);
  }
  if (typeof value.id === 'string' && (value.id.length > 200 || !ID_PATTERN.test(value.id))) errors.push('id harus stabil, maksimal 200 karakter, dan hanya berisi huruf kecil, angka, titik, garis bawah, garis miring, atau tanda hubung.');
  if (typeof value.name === 'string' && (value.name.length > 160 || !NAME_PATTERN.test(value.name))) errors.push('name harus berupa nama command kanonis yang valid dan maksimal 160 karakter.');
  if (typeof value.version === 'string' && !/^[0-9]+\.[0-9]+\.[0-9]+(?:-[0-9A-Za-z.-]+)?$/.test(value.version)) errors.push('version harus mengikuti format semver.');
  if (typeof value.description === 'string' && value.description.length > 4_000) errors.push('description maksimal 4000 karakter.');
  if (typeof value.domain === 'string' && value.domain.length > 120) errors.push('domain maksimal 120 karakter.');
  if (typeof value.owner === 'string' && value.owner.length > 200) errors.push('owner maksimal 200 karakter.');
  if (!value.input || typeof value.input !== 'object' || (value.input as { type?: unknown }).type !== 'object') errors.push('input harus berupa JSON schema object.');
  if (value.input && typeof value.input === 'object') errors.push(...validateSchema(value.input as JsonSchema, 'input'));
  if (value.output !== undefined) errors.push(...validateSchema(value.output as JsonSchema, 'output'));
  if (!['read', 'write', 'destructive', 'financial', 'sensitive', 'physical'].includes(String(value.risk))) errors.push('risk tidak dikenal.');
  if (value.mode !== undefined && !['local', 'remote', 'api', 'browser', 'workflow', 'device'].includes(String(value.mode))) errors.push('mode eksekusi tidak dikenal.');
  if (value.timeoutMs !== undefined && (typeof value.timeoutMs !== 'number' || !Number.isSafeInteger(value.timeoutMs) || value.timeoutMs < 1 || value.timeoutMs > 86_400_000)) errors.push('timeoutMs harus antara 1 dan 86400000.');
  for (const key of ['approvalRequired', 'idempotent'] as const) {
    if (value[key] !== undefined && typeof value[key] !== 'boolean') errors.push(`${key} harus berupa boolean.`);
  }
  for (const key of ['aliases', 'scopes', 'capabilities', 'platforms', 'tags'] as const) {
    const entries = value[key];
    if (entries !== undefined && (!Array.isArray(entries) || entries.some((entry) => typeof entry !== 'string' || !entry.trim() || entry.length > 200))) {
      errors.push(`${key} harus berupa array string tidak kosong dengan maksimal 200 karakter per item.`);
    } else if (Array.isArray(entries) && new Set(entries).size !== entries.length) {
      errors.push(`${key} tidak boleh berisi nilai duplikat.`);
    }
  }
  if (Array.isArray(value.aliases) && typeof value.name === 'string') {
    for (const alias of value.aliases) {
      if (typeof alias === 'string' && !NAME_PATTERN.test(alias)) errors.push(`alias tidak valid: ${alias}`);
      if (alias === value.name) errors.push('alias tidak boleh sama dengan name.');
    }
  }
  if (value.risk !== 'read' && value.idempotent === undefined) errors.push('idempotent harus dinyatakan eksplisit untuk command yang mengubah state.');
  if (value.risk === 'physical' && value.approvalRequired !== true) errors.push('command physical wajib membutuhkan approval eksplisit.');
  if (['destructive', 'financial', 'sensitive'].includes(String(value.risk)) && value.approvalRequired !== true) errors.push(`command ${String(value.risk)} wajib membutuhkan approval eksplisit.`);
  return errors;
}

export function validateInput(value: unknown, schema: JsonSchema, path = '$'): string[] {
  const errors: string[] = [];
  const fail = (message: string): void => { errors.push(`${path}: ${message}`); };
  if (schema.enum && !schema.enum.some((item) => Object.is(item, value))) fail('nilai tidak termasuk enum.');
  switch (schema.type) {
    case 'object': {
      if (!value || typeof value !== 'object' || Array.isArray(value)) { fail('harus berupa object.'); break; }
      const object = value as Record<string, unknown>;
      for (const key of schema.required ?? []) if (!Object.prototype.hasOwnProperty.call(object, key)) errors.push(`${path}.${key}: wajib diisi.`);
      for (const [key, child] of Object.entries(schema.properties ?? {})) {
        if (Object.prototype.hasOwnProperty.call(object, key)) errors.push(...validateInput(object[key], child, `${path}.${key}`));
      }
      if (schema.additionalProperties === false) {
        for (const key of Object.keys(object)) if (!Object.prototype.hasOwnProperty.call(schema.properties ?? {}, key)) errors.push(`${path}.${key}: properti tidak diizinkan.`);
      }
      break;
    }
    case 'array':
      if (!Array.isArray(value)) fail('harus berupa array.');
      else {
        if (schema.minItems !== undefined && value.length < schema.minItems) fail(`jumlah item minimal ${schema.minItems}.`);
        if (schema.maxItems !== undefined && value.length > schema.maxItems) fail(`jumlah item maksimal ${schema.maxItems}.`);
        if (schema.uniqueItems && new Set(value.map((item) => JSON.stringify(item))).size !== value.length) fail('item harus unik.');
        if (schema.items) value.forEach((item, index) => errors.push(...validateInput(item, schema.items!, `${path}[${index}]`)));
      }
      break;
    case 'string':
      if (typeof value !== 'string') fail('harus berupa string.');
      else {
        if (schema.minLength !== undefined && value.length < schema.minLength) fail(`panjang minimal ${schema.minLength}.`);
        if (schema.maxLength !== undefined && value.length > schema.maxLength) fail(`panjang maksimal ${schema.maxLength}.`);
        if (schema.pattern) { try { if (!new RegExp(schema.pattern).test(value)) fail('format string tidak sesuai pattern.'); } catch { fail('pattern schema tidak valid.'); } }
      }
      break;
    case 'number':
    case 'integer':
      if (typeof value !== 'number' || !Number.isFinite(value) || (schema.type === 'integer' && !Number.isInteger(value))) fail(`harus berupa ${schema.type}.`);
      else {
        if (schema.minimum !== undefined && value < schema.minimum) fail(`nilai minimal ${schema.minimum}.`);
        if (schema.maximum !== undefined && value > schema.maximum) fail(`nilai maksimal ${schema.maximum}.`);
      }
      break;
    case 'boolean':
      if (typeof value !== 'boolean') fail('harus berupa boolean.');
      break;
    case 'null':
      if (value !== null) fail('harus null.');
      break;
  }
  return errors;
}

export class CommandRegistry {
  readonly #commands = new Map<string, RegisteredCommand>();
  readonly #names = new Map<string, string>();

  register(manifest: CommandManifest, handler: CommandHandler): void {
    const errors = validateManifest(manifest);
    if (errors.length) throw new CommandRegistryError(errors.join(' '), 'INVALID_MANIFEST');
    if (typeof handler !== 'function') throw new CommandRegistryError('Handler command harus berupa function.', 'INVALID_HANDLER');
    if (this.#commands.has(manifest.id)) throw new CommandRegistryError(`Command id sudah terdaftar: ${manifest.id}`, 'DUPLICATE_ID');
    const names = [manifest.name, ...(manifest.aliases ?? [])];
    for (const name of names) {
      if (this.#names.has(name)) throw new CommandRegistryError(`Nama command/alias bentrok: ${name}`, 'NAME_CONFLICT');
    }
    const registered = { manifest: cloneManifest(manifest), handler };
    this.#commands.set(manifest.id, registered);
    for (const name of names) this.#names.set(name, manifest.id);
  }

  unregister(id: string): boolean {
    const command = this.#commands.get(id);
    if (!command) return false;
    this.#commands.delete(id);
    for (const name of [command.manifest.name, ...(command.manifest.aliases ?? [])]) this.#names.delete(name);
    return true;
  }

  resolve(nameOrId: string): RegisteredCommand | undefined {
    const id = this.#commands.has(nameOrId) ? nameOrId : this.#names.get(nameOrId);
    return id ? this.#commands.get(id) : undefined;
  }

  list(filter: { domain?: string; owner?: string; tag?: string } = {}): ReadonlyArray<Readonly<CommandManifest>> {
    return [...this.#commands.values()]
      .map(({ manifest }) => manifest)
      .filter((manifest) =>
        (!filter.domain || manifest.domain === filter.domain) &&
        (!filter.owner || manifest.owner === filter.owner) &&
        (!filter.tag || manifest.tags?.includes(filter.tag)),
      )
      .sort((a, b) => a.name.localeCompare(b.name));
  }

  get size(): number { return this.#commands.size; }
}

export interface ApprovalRequest {
  manifest: Readonly<CommandManifest>;
  input: Record<string, JsonValue>;
  actor?: string;
}

export interface ExecutionPolicy {
  authorize?: (manifest: Readonly<CommandManifest>, actor?: string) => boolean | Promise<boolean>;
  approve?: (request: ApprovalRequest) => boolean | Promise<boolean>;
  audit?: (event: CommandAuditEvent) => void | Promise<void>;
}

export interface CommandAuditEvent {
  commandId: string;
  commandName: string;
  actor?: string;
  phase: 'planned' | 'started' | 'succeeded' | 'failed' | 'denied' | 'cancelled' | 'timed_out';
  timestamp: string;
  risk: CommandRisk;
  message?: string;
}

export interface ExecuteOptions {
  actor?: string;
  cwd?: string;
  metadata?: Record<string, unknown>;
  dryRun?: boolean;
  signal?: AbortSignal;
  policy?: ExecutionPolicy;
}

export interface ExecutionPlan {
  commandId: string;
  commandName: string;
  risk: CommandRisk;
  requiresApproval: boolean;
  scopes: readonly string[];
  dryRun: true;
}

export class CommandExecutor {
  constructor(private readonly registry: CommandRegistry) {}

  plan(name: string, input: Record<string, JsonValue> = {}): ExecutionPlan {
    const command = this.registry.resolve(name);
    if (!command) throw new CommandRegistryError(`Command tidak ditemukan: ${name}`, 'COMMAND_NOT_FOUND');
    const errors = validateInput(input, command.manifest.input);
    if (errors.length) throw new CommandRegistryError(errors.join(' '), 'INVALID_INPUT');
    return {
      commandId: command.manifest.id,
      commandName: command.manifest.name,
      risk: command.manifest.risk,
      requiresApproval: command.manifest.approvalRequired === true,
      scopes: command.manifest.scopes ?? [],
      dryRun: true,
    };
  }

  async execute(name: string, input: Record<string, JsonValue> = {}, options: ExecuteOptions = {}): Promise<CommandResult> {
    const command = this.registry.resolve(name);
    if (!command) return { ok: false, code: 'COMMAND_NOT_FOUND', message: `Command tidak ditemukan: ${name}` };
    const manifest = command.manifest;
    const emit = async (phase: CommandAuditEvent['phase'], message?: string): Promise<void> => {
      await options.policy?.audit?.({
        commandId: manifest.id, commandName: manifest.name, ...(options.actor ? { actor: options.actor } : {}),
        phase, timestamp: new Date().toISOString(), risk: manifest.risk, ...(message ? { message } : {}),
      });
    };
    const auditFailure = (error: unknown): CommandResult => ({
      ok: false, code: 'AUDIT_FAILED', message: error instanceof Error ? error.message : String(error),
    });
    const errors = validateInput(input, manifest.input);
    if (errors.length) {
      try { await emit('failed', errors.join(' ')); } catch (error) { return auditFailure(error); }
      return { ok: false, code: 'INVALID_INPUT', message: errors.join(' ') };
    }
    if (options.signal?.aborted) {
      try { await emit('cancelled', 'Eksekusi dibatalkan sebelum pemeriksaan izin.'); } catch (error) { return auditFailure(error); }
      return { ok: false, code: 'CANCELLED', message: 'Eksekusi dibatalkan sebelum dimulai.' };
    }
    let allowed: boolean;
    try {
      allowed = await options.policy?.authorize?.(manifest, options.actor) ?? false;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      try { await emit('failed', `Policy authorization gagal: ${message}`); } catch (auditError) { return auditFailure(auditError); }
      return { ok: false, code: 'POLICY_ERROR', message };
    }
    if (options.signal?.aborted) {
      try { await emit('cancelled', 'Eksekusi dibatalkan saat pemeriksaan izin.'); } catch (error) { return auditFailure(error); }
      return { ok: false, code: 'CANCELLED', message: 'Eksekusi dibatalkan sebelum handler dimulai.' };
    }
    if (!allowed) {
      try { await emit('denied', 'Policy tidak memberikan izin.'); } catch (error) { return auditFailure(error); }
      return { ok: false, code: 'FORBIDDEN', message: 'Izin command tidak diberikan oleh policy.' };
    }
    if (options.dryRun) {
      try { await emit('planned'); } catch (error) { return auditFailure(error); }
      return { ok: true, data: this.plan(name, input) as unknown as JsonValue, message: 'Rencana dibuat; handler tidak dijalankan.' };
    }
    if (manifest.approvalRequired) {
      let approved: boolean;
      try {
        approved = await options.policy?.approve?.({ manifest, input, ...(options.actor ? { actor: options.actor } : {}) }) ?? false;
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        try { await emit('failed', `Approval policy gagal: ${message}`); } catch (auditError) { return auditFailure(auditError); }
        return { ok: false, code: 'POLICY_ERROR', message };
      }
      if (!approved) {
        try { await emit('denied', 'Approval manusia tidak tersedia atau ditolak.'); } catch (error) { return auditFailure(error); }
        return { ok: false, code: 'APPROVAL_REQUIRED', message: 'Command membutuhkan approval eksplisit.' };
      }
    }
    if (options.signal?.aborted) {
      try { await emit('cancelled', 'Eksekusi dibatalkan sebelum handler dimulai.'); } catch (error) { return auditFailure(error); }
      return { ok: false, code: 'CANCELLED', message: 'Eksekusi dibatalkan sebelum handler dimulai.' };
    }
    const controller = new AbortController();
    const forwardAbort = (): void => controller.abort(options.signal?.reason);
    if (options.signal?.aborted) forwardAbort();
    else options.signal?.addEventListener('abort', forwardAbort, { once: true });
    const timeout = manifest.timeoutMs ? setTimeout(() => controller.abort(new Error('Command timeout')), manifest.timeoutMs) : undefined;
    let abortListener: (() => void) | undefined;
    const abortPromise = new Promise<never>((_resolve, reject) => {
      abortListener = () => reject(controller.signal.reason ?? new Error('Command aborted'));
      if (controller.signal.aborted) abortListener();
      else controller.signal.addEventListener('abort', abortListener, { once: true });
    });
    try {
      try {
        await emit('started');
      } catch (error) {
        return { ok: false, code: 'AUDIT_FAILED', message: error instanceof Error ? error.message : String(error) };
      }
      const handlerPromise = Promise.resolve(command.handler(input, {
        commandId: manifest.id, signal: controller.signal, cwd: options.cwd ?? process.cwd(),
        ...(options.actor ? { actor: options.actor } : {}), metadata: Object.freeze({ ...(options.metadata ?? {}) }),
      }));
      const result = await Promise.race([handlerPromise, abortPromise]);
      if (!result || typeof result.ok !== 'boolean') throw new CommandRegistryError('Handler menghasilkan CommandResult yang tidak valid.', 'INVALID_RESULT');
      if (manifest.output && result.data !== undefined) {
        const outputErrors = validateInput(result.data, manifest.output);
        if (outputErrors.length) throw new CommandRegistryError('Output handler tidak valid: ' + outputErrors.join(' '), 'INVALID_RESULT');
      }
      try {
        if (result.ok) await emit('succeeded');
        else await emit('failed', result.message);
      } catch (error) {
        return { ok: false, code: 'AUDIT_FAILED', message: error instanceof Error ? error.message : String(error) };
      }
      return result;
    } catch (error) {
      const timedOut = controller.signal.aborted && !options.signal?.aborted;
      const cancelled = options.signal?.aborted === true;
      const message = error instanceof Error ? error.message : String(error);
      try {
        await emit(cancelled ? 'cancelled' : timedOut ? 'timed_out' : 'failed', message);
      } catch (auditError) {
        return { ok: false, code: 'AUDIT_FAILED', message: auditError instanceof Error ? auditError.message : String(auditError) };
      }
      return { ok: false, code: cancelled ? 'CANCELLED' : timedOut ? 'TIMEOUT' : 'HANDLER_ERROR', message };
    } finally {
      if (timeout) clearTimeout(timeout);
      if (abortListener) controller.signal.removeEventListener('abort', abortListener);
      options.signal?.removeEventListener('abort', forwardAbort);
    }
  }
}


/** Declarative provider contract used by first- and third-party extensions. */
export interface CommandProvider {
  id: string;
  version: string;
  commands: ReadonlyArray<{ manifest: CommandManifest; handler: CommandHandler }>;
}

export interface ProviderRegistration {
  providerId: string;
  commandIds: string[];
  dispose(): void;
}

/** Registers a provider atomically and returns an idempotent disposer. */
export function registerProvider(registry: CommandRegistry, provider: CommandProvider): ProviderRegistration {
  if (!(registry instanceof CommandRegistry)) throw new CommandRegistryError('Registry command tidak valid.', 'INVALID_REGISTRY');
  if (!provider || typeof provider !== 'object' || Array.isArray(provider) ||
      typeof provider.id !== 'string' || !provider.id.trim() || provider.id.length > 200 ||
      typeof provider.version !== 'string' || !/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/.test(provider.version)) {
    throw new CommandRegistryError('Provider harus memiliki id dan versi semver yang valid.', 'INVALID_PROVIDER');
  }
  if (!Array.isArray(provider.commands) || provider.commands.length === 0) throw new CommandRegistryError('Provider harus menyediakan minimal satu command.', 'EMPTY_PROVIDER');
  if (provider.commands.some((entry) => !entry || typeof entry !== 'object' || !entry.manifest || typeof entry.manifest !== 'object' || typeof entry.handler !== 'function')) {
    throw new CommandRegistryError('Setiap entry provider harus memiliki manifest dan handler valid.', 'INVALID_PROVIDER_COMMAND');
  }
  const ids = provider.commands.map(({ manifest }) => manifest.id);
  if (new Set(ids).size !== ids.length) throw new CommandRegistryError('Provider mendeklarasikan command id duplikat.', 'DUPLICATE_ID');
  for (const { manifest } of provider.commands) {
    if (manifest.owner !== provider.id) throw new CommandRegistryError(`Owner manifest ${manifest.id} harus sama dengan provider ${provider.id}.`, 'PROVIDER_OWNER_MISMATCH');
    if (registry.resolve(manifest.id)) throw new CommandRegistryError(`Command id sudah terdaftar: ${manifest.id}`, 'DUPLICATE_ID');
    for (const name of [manifest.name, ...(manifest.aliases ?? [])]) {
      if (registry.resolve(name)) throw new CommandRegistryError(`Nama command/alias bentrok: ${name}`, 'NAME_CONFLICT');
    }
  }
  const registered: string[] = [];
  try {
    for (const entry of provider.commands) {
      registry.register(entry.manifest, entry.handler);
      registered.push(entry.manifest.id);
    }
  } catch (error) {
    for (const id of registered) registry.unregister(id);
    throw error;
  }
  let disposed = false;
  return {
    providerId: provider.id,
    commandIds: [...registered],
    dispose() {
      if (disposed) return;
      disposed = true;
      for (const id of registered) registry.unregister(id);
    },
  };
}

export type TrustedProviderRegistrationResult =
  | { ok: true; registration: ProviderRegistration; keyId: string; payloadDigest: string }
  | { ok: false; verification: Extract<ProviderVerificationResult, { ok: false }> };

/**
 * Verifies signed provider metadata before making any command executable.
 * Hosts should use this admission helper instead of registerProvider for signed extensions.
 */
export function registerTrustedProvider(
  registry: CommandRegistry,
  provider: CommandProvider,
  signature: ProviderSignature,
  trustPolicy: ProviderTrustPolicy,
): TrustedProviderRegistrationResult {
  const verification = verifyProviderSignature(provider, signature, trustPolicy);
  if (!verification.ok) return { ok: false, verification };
  const registration = registerProvider(registry, provider);
  return {
    ok: true,
    registration,
    keyId: verification.keyId,
    payloadDigest: verification.payloadDigest,
  };
}

export interface CommandToolDefinition {
  name: string;
  description: string;
  inputSchema: JsonSchema;
  commandId: string;
}

/** Converts registered commands into provider-neutral AI/workflow tool metadata. */
export function listCommandTools(registry: CommandRegistry): CommandToolDefinition[] {
  return registry.list().map((manifest) => ({
    name: manifest.name,
    description: manifest.description,
    inputSchema: structuredClone(manifest.input),
    commandId: manifest.id,
  }));
}

/** Tool calls use the same policy/executor as CLI commands; no bypass path exists. */
export function executeCommandTool(
  executor: CommandExecutor,
  name: string,
  input: Record<string, JsonValue>,
  options: ExecuteOptions,
): Promise<CommandResult> {
  return executor.execute(name, input, options);
}

/** Transport contract only: provider supplies authenticated, bounded I/O implementation. */
export interface RemoteCommandTransport {
  invoke(commandId: string, input: Record<string, JsonValue>, context: CommandContext): Promise<CommandResult>;
}

export function createRemoteCommandHandler(commandId: string, transport: RemoteCommandTransport): CommandHandler {
  if (typeof commandId !== 'string' || !commandId.trim() || commandId.length > 200) {
    throw new CommandRegistryError('Remote command id tidak valid.', 'INVALID_REMOTE_COMMAND');
  }
  if (!transport || typeof transport.invoke !== 'function') {
    throw new CommandRegistryError('Remote transport harus menyediakan invoke().', 'INVALID_REMOTE_TRANSPORT');
  }
  return (input, context) => transport.invoke(commandId, input, context);
}

/** Device adapters must implement their own validated interlocks and emergency stop. */
export interface DeviceSafetyInterlock {
  verifySafeState(context: CommandContext): Promise<boolean>;
  emergencyStop(reason: string): Promise<void>;
}

export function createInterlockedDeviceHandler(
  interlock: DeviceSafetyInterlock,
  actuate: CommandHandler,
): CommandHandler {
  if (!interlock || typeof interlock.verifySafeState !== 'function' || typeof interlock.emergencyStop !== 'function') {
    throw new CommandRegistryError('Device interlock harus menyediakan preflight dan emergency stop.', 'INVALID_DEVICE_INTERLOCK');
  }
  if (typeof actuate !== 'function') throw new CommandRegistryError('Device actuator harus berupa handler.', 'INVALID_DEVICE_HANDLER');
  return async (input, context) => {
    if (!context?.signal || typeof context.signal.aborted !== 'boolean') return { ok: false, code: 'INVALID_CONTEXT', message: 'Device command membutuhkan AbortSignal.' };
    if (context.signal.aborted) return { ok: false, code: 'CANCELLED', message: 'Device action cancelled before preflight.' };
    const safe = await interlock.verifySafeState(context);
    if (context.signal.aborted) return { ok: false, code: 'CANCELLED', message: 'Device action cancelled during safety preflight.' };
    if (!safe) return { ok: false, code: 'INTERLOCK_BLOCKED', message: 'Device interlock did not confirm a safe state.' };
    let result: CommandResult;
    try {
      result = await actuate(input, context);
    } catch (error) {
      try {
        await interlock.emergencyStop(error instanceof Error ? error.message : String(error));
      } catch (stopError) {
        return { ok: false, code: 'EMERGENCY_STOP_FAILED', message: stopError instanceof Error ? stopError.message : String(stopError) };
      }
      throw error;
    }
    if (!result.ok || context.signal.aborted) {
      try {
        await interlock.emergencyStop(context.signal.aborted ? 'Device action cancelled during actuation.' : result.message ?? 'Device action failed.');
      } catch (stopError) {
        return { ok: false, code: 'EMERGENCY_STOP_FAILED', message: stopError instanceof Error ? stopError.message : String(stopError) };
      }
    }
    if (context.signal.aborted) return { ok: false, code: 'CANCELLED', message: 'Device action cancelled during actuation.' };
    return result;
  };
}


export interface CommandApiRequest {
  method: 'GET' | 'POST';
  path: string;
  body?: string;
  actor?: string;
}
export interface CommandApiResponse {
  status: number;
  body: Record<string, JsonValue> | ReadonlyArray<Readonly<CommandManifest>> | ManagedExecutionSnapshot[];
}

/** Framework-neutral API adapter. Mount behind authentication, CSRF, rate-limit and network middleware. */
export async function handleCommandApiRequest(
  registry: CommandRegistry,
  executor: CommandExecutor,
  request: CommandApiRequest,
  options: { policy?: ExecutionPolicy; maxBodyBytes?: number; executionManager?: CommandExecutionManager } = {},
): Promise<CommandApiResponse> {
  if (!(registry instanceof CommandRegistry) || !(executor instanceof CommandExecutor)) {
    return { status: 500, body: { ok: false, code: 'INVALID_SERVER_DEPENDENCY', message: 'Registry atau executor API tidak valid.' } };
  }
  if (!options || typeof options !== 'object' || Array.isArray(options) ||
      (options.executionManager !== undefined && !(options.executionManager instanceof CommandExecutionManager))) {
    return { status: 500, body: { ok: false, code: 'INVALID_SERVER_OPTIONS', message: 'Opsi API tidak valid.' } };
  }
  if (!request || typeof request !== 'object' || Array.isArray(request) ||
      typeof request.path !== 'string' || request.path.length > 2_048 ||
      /[\u0000-\u001f\u007f]/.test(request.path) || request.path.includes('?') || request.path.includes('#')) {
    return { status: 400, body: { ok: false, code: 'INVALID_REQUEST', message: 'Request command API tidak valid.' } };
  }
  if (request.actor !== undefined && (typeof request.actor !== 'string' || !request.actor.trim() || request.actor.length > 200)) {
    return { status: 401, body: { ok: false, code: 'INVALID_ACTOR', message: 'Identitas actor tidak valid.' } };
  }
  if (!['GET', 'POST'].includes(String(request.method))) {
    return { status: request.path === '/executions' || request.path.startsWith('/executions/') ? 401 : 405,
      body: { ok: false, code: request.path.startsWith('/executions') && !request.actor ? 'AUTHENTICATION_REQUIRED' : 'METHOD_NOT_ALLOWED',
        message: request.path.startsWith('/executions') && !request.actor ? 'Actor terautentikasi wajib tersedia.' : 'Method tidak didukung.' } };
  }
  const maxBodyBytes = options.maxBodyBytes ?? 64 * 1024;
  if (!Number.isSafeInteger(maxBodyBytes) || maxBodyBytes < 1 || maxBodyBytes > 10 * 1024 * 1024) {
    return { status: 500, body: { ok: false, code: 'INVALID_SERVER_LIMIT', message: 'Batas body API harus antara 1 byte dan 10 MiB.' } };
  }
  if (request.body !== undefined && typeof request.body !== 'string') {
    return { status: 400, body: { ok: false, code: 'INVALID_BODY', message: 'Body request harus berupa string JSON.' } };
  }
  const manager = options.executionManager;
  if (request.method === 'GET' && request.path === '/commands') return { status: 200, body: registry.list() };

  if (request.path === '/executions' || request.path.startsWith('/executions/')) {
    if (!request.actor) return { status: 401, body: { ok: false, code: 'AUTHENTICATION_REQUIRED', message: 'Actor terautentikasi wajib tersedia.' } };
    if (!manager) return { status: 503, body: { ok: false, code: 'EXECUTION_MANAGER_UNAVAILABLE', message: 'Execution manager belum dikonfigurasi.' } };
    if (request.method === 'GET' && request.path === '/executions') {
      return { status: 200, body: manager.list({ actor: request.actor }) };
    }
    const match = /^\/executions\/([^/]+)(?:\/(cancel))?$/.exec(request.path);
    if (!match) return { status: 404, body: { ok: false, code: 'NOT_FOUND', message: 'Route execution tidak ditemukan.' } };
    const id = match[1]!;
    if (request.method === 'GET' && !match[2]) {
      const execution = manager.get(id, request.actor);
      return execution ? { status: 200, body: execution as unknown as Record<string, JsonValue> }
        : { status: 404, body: { ok: false, code: 'EXECUTION_NOT_FOUND', message: 'Execution tidak ditemukan.' } };
    }
    if (request.method === 'POST' && match[2] === 'cancel') {
      const execution = manager.get(id, request.actor);
      if (!execution) return { status: 404, body: { ok: false, code: 'EXECUTION_NOT_FOUND', message: 'Execution tidak ditemukan.' } };
      return manager.cancel(id, 'Cancelled through command API.', request.actor)
        ? { status: 202, body: { ok: true, id, status: 'cancelling' } }
        : { status: 409, body: { ok: false, code: 'NOT_CANCELLABLE', message: 'Execution sudah terminal atau sedang dibatalkan.' } };
    }
    return { status: 405, body: { ok: false, code: 'METHOD_NOT_ALLOWED', message: 'Method tidak didukung.' } };
  }

  const match = /^\/commands\/([^/]+)(?:\/(plan|execute|start))?$/.exec(request.path);
  if (!match) return { status: 404, body: { ok: false, code: 'NOT_FOUND', message: 'Route command tidak ditemukan.' } };
  let name: string;
  try { name = decodeURIComponent(match[1]!); }
  catch { return { status: 400, body: { ok: false, code: 'INVALID_NAME', message: 'Nama command tidak valid.' } }; }
  if (request.method === 'GET' && !match[2]) {
    const command = registry.resolve(name);
    return command ? { status: 200, body: command.manifest as unknown as Record<string, JsonValue> }
      : { status: 404, body: { ok: false, code: 'COMMAND_NOT_FOUND', message: 'Command tidak ditemukan.' } };
  }
  if (request.method !== 'POST' || !match[2]) return { status: 405, body: { ok: false, code: 'METHOD_NOT_ALLOWED', message: 'Method tidak didukung.' } };
  const raw = request.body ?? '{}';
  if (new TextEncoder().encode(raw).byteLength > maxBodyBytes) {
    return { status: 413, body: { ok: false, code: 'PAYLOAD_TOO_LARGE', message: 'Input melewati batas ukuran.' } };
  }
  let input: unknown;
  try { input = JSON.parse(raw); }
  catch { return { status: 400, body: { ok: false, code: 'INVALID_JSON', message: 'Body harus berupa JSON valid.' } }; }
  if (!input || typeof input !== 'object' || Array.isArray(input)) return { status: 400, body: { ok: false, code: 'INVALID_INPUT', message: 'Body harus berupa JSON object.' } };
  const safeInput = input as Record<string, JsonValue>;
  if (match[2] === 'start') {
    if (!request.actor) return { status: 401, body: { ok: false, code: 'AUTHENTICATION_REQUIRED', message: 'Actor terautentikasi wajib tersedia.' } };
    if (!manager) return { status: 503, body: { ok: false, code: 'EXECUTION_MANAGER_UNAVAILABLE', message: 'Execution manager belum dikonfigurasi.' } };
    try {
      executor.plan(name, safeInput);
    } catch (error) {
      const code = error instanceof CommandRegistryError ? error.code : 'INVALID_INPUT';
      return code === 'COMMAND_NOT_FOUND'
        ? { status: 404, body: { ok: false, code, message: error instanceof Error ? error.message : 'Command tidak ditemukan.' } }
        : { status: 422, body: { ok: false, code, message: error instanceof Error ? error.message : 'Input command tidak valid.' } };
    }
    try {
      const execution = manager.start(name, safeInput, {
        actor: request.actor, ...(options.policy ? { policy: options.policy } : {}),
      });
      return { status: 202, body: execution as unknown as Record<string, JsonValue> };
    } catch (error) {
      const code = error instanceof CommandRegistryError ? error.code : 'EXECUTION_START_FAILED';
      const status = code === 'EXECUTION_CAPACITY' || code === 'ACTOR_EXECUTION_CAPACITY' ? 429 : 500;
      return { status, body: { ok: false, code, message: error instanceof Error ? error.message : 'Execution tidak dapat dimulai.' } };
    }
  }
  const result = await executor.execute(name, safeInput, {
    ...(request.actor ? { actor: request.actor } : {}),
    dryRun: match[2] === 'plan',
    ...(options.policy ? { policy: options.policy } : {}),
  });
  const status = result.ok ? 200 : result.code === 'COMMAND_NOT_FOUND' ? 404
    : result.code === 'FORBIDDEN' || result.code === 'APPROVAL_REQUIRED' ? 403
    : result.code === 'INVALID_INPUT' ? 422 : 500;
  return { status, body: result as unknown as Record<string, JsonValue> };
}

export interface ResolvedCommandIntent {
  commandName: string;
  input: Record<string, JsonValue>;
  confidence: number;
  explanation?: string;
}
export interface CommandIntentResolver {
  resolve(intent: string, commands: ReadonlyArray<Readonly<CommandManifest>>): Promise<ResolvedCommandIntent | null>;
}

/** Natural-language intent produces a dry-run plan only; it never auto-executes. */
export async function planCommandIntent(
  registry: CommandRegistry,
  executor: CommandExecutor,
  resolver: CommandIntentResolver,
  intent: string,
  options: { minimumConfidence?: number; actor?: string; policy?: ExecutionPolicy } = {},
): Promise<CommandResult> {
  if (typeof intent !== 'string' || !intent.trim()) return { ok: false, code: 'EMPTY_INTENT', message: 'Instruksi tidak boleh kosong.' };
  if (!resolver || typeof resolver.resolve !== 'function') return { ok: false, code: 'INVALID_RESOLVER', message: 'Resolver intent tidak valid.' };
  const minimumConfidence = options.minimumConfidence ?? 0.8;
  if (!Number.isFinite(minimumConfidence) || minimumConfidence < 0 || minimumConfidence > 1) {
    return { ok: false, code: 'INVALID_CONFIDENCE_THRESHOLD', message: 'Ambang confidence harus berada di antara 0 dan 1.' };
  }
  let resolved: ResolvedCommandIntent | null;
  try { resolved = await resolver.resolve(intent, registry.list()); }
  catch (error) { return { ok: false, code: 'INTENT_RESOLVER_ERROR', message: error instanceof Error ? error.message : String(error) }; }
  if (!resolved) return { ok: false, code: 'INTENT_UNRESOLVED', message: 'Tidak ada command yang cocok.' };
  if (typeof resolved !== 'object' || typeof resolved.commandName !== 'string' || !resolved.commandName.trim() ||
      !resolved.input || typeof resolved.input !== 'object' || Array.isArray(resolved.input) ||
      !Number.isFinite(resolved.confidence) || resolved.confidence < 0 || resolved.confidence > 1) {
    return { ok: false, code: 'INVALID_RESOLUTION', message: 'Resolver menghasilkan intent yang tidak valid.' };
  }
  if (resolved.confidence < minimumConfidence) {
    return { ok: false, code: 'LOW_CONFIDENCE', message: 'Keyakinan intent di bawah ambang; minta klarifikasi.' };
  }
  return executor.execute(resolved.commandName, resolved.input, {
    ...(options.actor ? { actor: options.actor } : {}),
    dryRun: true,
    ...(options.policy ? { policy: options.policy } : {}),
  });
}

export { createFilesystemProvider } from './providers/filesystem.js';
export type { FilesystemProviderOptions } from './providers/filesystem.js';


export type ManagedExecutionStatus = 'running' | 'succeeded' | 'failed' | 'cancelled';

export interface ManagedExecutionSnapshot {
  id: string;
  commandName: string;
  status: ManagedExecutionStatus;
  createdAt: string;
  updatedAt: string;
  result?: CommandResult;
}

interface ManagedExecutionRecord extends ManagedExecutionSnapshot {
  controller: AbortController;
  actor?: string;
  waiters: Set<(snapshot: ManagedExecutionSnapshot) => void>;
}

/** Process-local execution tracking. Hosts must provide persistence for restart recovery. */
export class CommandExecutionManager {
  readonly #records = new Map<string, ManagedExecutionRecord>();

  constructor(private readonly executor: CommandExecutor, private readonly options: { maxRecords?: number; maxActive?: number; maxActivePerActor?: number } = {}) {
    if (!(executor instanceof CommandExecutor)) throw new CommandRegistryError('Execution manager membutuhkan CommandExecutor yang valid.', 'INVALID_EXECUTOR');
    if (!options || typeof options !== 'object' || Array.isArray(options)) throw new CommandRegistryError('Opsi execution manager tidak valid.', 'INVALID_MANAGER_OPTIONS');
    const maxRecords = options.maxRecords ?? 500;
    const maxActive = options.maxActive ?? 100;
    const maxActivePerActor = options.maxActivePerActor ?? 20;
    if (!Number.isInteger(maxRecords) || maxRecords < 1 || !Number.isInteger(maxActive) || maxActive < 1 ||
      !Number.isInteger(maxActivePerActor) || maxActivePerActor < 1 || maxActivePerActor > maxActive) {
      throw new CommandRegistryError('Batas manager harus bilangan bulat positif dan maxActivePerActor tidak boleh melebihi maxActive.', 'INVALID_MANAGER_OPTIONS');
    }
  }

  start(name: string, input: Record<string, JsonValue> = {}, options: Omit<ExecuteOptions, 'signal'> = {}): ManagedExecutionSnapshot {
    if (typeof name !== 'string' || !name.trim() || name.length > 160) throw new CommandRegistryError('Nama command tidak valid.', 'INVALID_COMMAND_NAME');
    if (!options || typeof options !== 'object' || Array.isArray(options)) throw new CommandRegistryError('Opsi execution tidak valid.', 'INVALID_EXECUTE_OPTIONS');
    if (options.actor !== undefined && (typeof options.actor !== 'string' || !options.actor.trim() || options.actor.length > 200)) {
      throw new CommandRegistryError('Actor execution tidak valid.', 'INVALID_ACTOR');
    }
    if (input === null || typeof input !== 'object' || Array.isArray(input)) throw new CommandRegistryError('Input execution harus berupa object.', 'INVALID_INPUT');
    const active = [...this.#records.values()].filter((record) => record.status === 'running');
    if (active.length >= (this.options.maxActive ?? 100)) throw new CommandRegistryError('Batas eksekusi aktif global tercapai.', 'EXECUTION_CAPACITY');
    if (options.actor && active.filter((record) => record.actor === options.actor).length >= (this.options.maxActivePerActor ?? 20)) {
      throw new CommandRegistryError('Batas eksekusi aktif untuk actor tercapai.', 'ACTOR_EXECUTION_CAPACITY');
    }
    const now = new Date().toISOString();
    this.executor.plan(name, input);
    const id = `qexec-${randomUUID()}`;
    const record: ManagedExecutionRecord = {
      id, commandName: name, status: 'running', createdAt: now, updatedAt: now,
      controller: new AbortController(), waiters: new Set(),
      ...(options.actor ? { actor: options.actor } : {}),
    };
    this.#records.set(id, record);
    this.#prune();
    void this.executor.execute(name, input, { ...options, signal: record.controller.signal })
      .then((result) => {
        record.result = result;
        record.status = result.code === 'CANCELLED' ? 'cancelled' : result.ok ? 'succeeded' : 'failed';
        record.updatedAt = new Date().toISOString();
        this.#notify(record);
        this.#prune();
      })
      .catch((error: unknown) => {
        record.result = { ok: false, code: 'MANAGER_ERROR', message: error instanceof Error ? error.message : String(error) };
        record.status = 'failed';
        record.updatedAt = new Date().toISOString();
        this.#notify(record);
        this.#prune();
      });
    return this.#snapshot(record);
  }

  get(id: string, actor?: string): ManagedExecutionSnapshot | undefined {
    if (typeof id !== 'string' || !id.trim()) return undefined;
    if (actor !== undefined && (typeof actor !== 'string' || !actor.trim() || actor.length > 200)) return undefined;
    const record = this.#records.get(id);
    if (!record || (actor !== undefined && record.actor !== actor)) return undefined;
    return this.#snapshot(record);
  }

  list(filter: { actor?: string; status?: ManagedExecutionStatus; limit?: number } = {}): ManagedExecutionSnapshot[] {
    const limit = filter.limit ?? 100;
    if (!Number.isInteger(limit) || limit < 1 || limit > 500) {
      throw new CommandRegistryError('limit harus bilangan bulat antara 1 dan 500.', 'INVALID_LIST_LIMIT');
    }
    if (filter.status !== undefined && !['running', 'succeeded', 'failed', 'cancelled'].includes(filter.status)) {
      throw new CommandRegistryError('status execution tidak dikenal.', 'INVALID_EXECUTION_STATUS');
    }
    if (filter.actor !== undefined && (typeof filter.actor !== 'string' || !filter.actor.trim() || filter.actor.length > 200)) {
      throw new CommandRegistryError('actor filter tidak valid.', 'INVALID_ACTOR');
    }
    return [...this.#records.values()]
      .filter((record) => filter.actor === undefined || record.actor === filter.actor)
      .filter((record) => filter.status === undefined || record.status === filter.status)
      .sort((left, right) => right.createdAt.localeCompare(left.createdAt))
      .slice(0, limit)
      .map((record) => this.#snapshot(record));
  }

  async waitFor(id: string, options: { actor?: string; timeoutMs?: number } = {}): Promise<ManagedExecutionSnapshot | undefined> {
    if (typeof id !== 'string' || !id.trim() || !options || typeof options !== 'object' || Array.isArray(options)) return undefined;
    if (options.actor !== undefined && (typeof options.actor !== 'string' || !options.actor.trim() || options.actor.length > 200)) {
      throw new CommandRegistryError('Actor wait filter tidak valid.', 'INVALID_ACTOR');
    }
    const timeoutMs = options.timeoutMs ?? 30_000;
    if (!Number.isInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 300_000) {
      throw new CommandRegistryError('timeoutMs harus antara 1 dan 300000.', 'INVALID_WAIT_TIMEOUT');
    }
    const record = this.#records.get(id);
    if (!record || (options.actor !== undefined && record.actor !== options.actor)) return undefined;
    if (record.status !== 'running') return this.#snapshot(record);
    return new Promise((resolve) => {
      const waiter = (snapshot: ManagedExecutionSnapshot): void => {
        clearTimeout(timer);
        record.waiters.delete(waiter);
        resolve(snapshot);
      };
      const timer = setTimeout(() => {
        record.waiters.delete(waiter);
        resolve(this.get(id, options.actor));
      }, timeoutMs);
      record.waiters.add(waiter);
    });
  }

  cancel(id: string, reason = 'Execution cancelled by caller.', actor?: string): boolean {
    if (typeof id !== 'string' || !id.trim() || typeof reason !== 'string' || !reason.trim() || reason.length > 2_000) return false;
    if (actor !== undefined && (typeof actor !== 'string' || !actor.trim() || actor.length > 200)) return false;
    const record = this.#records.get(id);
    if (!record || record.status !== 'running' || record.controller.signal.aborted ||
      (actor !== undefined && record.actor !== actor)) return false;
    record.controller.abort(new Error(reason));
    return true;
  }

  cancelAll(reason = 'Execution manager is shutting down.', actor?: string): number {
    if (typeof reason !== 'string' || !reason.trim() || reason.length > 2_000) {
      throw new CommandRegistryError('Alasan pembatalan harus berupa string tidak kosong maksimal 2000 karakter.', 'INVALID_CANCEL_REASON');
    }
    if (actor !== undefined && (typeof actor !== 'string' || !actor.trim() || actor.length > 200)) {
      throw new CommandRegistryError('Actor pembatalan tidak valid.', 'INVALID_ACTOR');
    }
    let cancelled = 0;
    for (const record of this.#records.values()) {
      if (record.status === 'running' && !record.controller.signal.aborted && (actor === undefined || record.actor === actor)) {
        record.controller.abort(new Error(reason));
        cancelled += 1;
      }
    }
    return cancelled;
  }

  #notify(record: ManagedExecutionRecord): void {
    const snapshot = this.#snapshot(record);
    for (const waiter of [...record.waiters]) waiter(snapshot);
  }

  #snapshot(record: ManagedExecutionRecord): ManagedExecutionSnapshot {
    return {
      id: record.id, commandName: record.commandName, status: record.status,
      createdAt: record.createdAt, updatedAt: record.updatedAt,
      ...(record.result ? { result: structuredClone(record.result) } : {}),
    };
  }

  #prune(): void {
    const maxRecords = this.options.maxRecords ?? 500;
    const terminal = [...this.#records.values()]
      .filter((record) => record.status !== 'running')
      .sort((left, right) => left.createdAt.localeCompare(right.createdAt));
    while (this.#records.size > maxRecords && terminal.length) this.#records.delete(terminal.shift()!.id);
  }
}

/** Minimal persistence boundary; database/queue implementations remain host-owned. */
export interface CommandAuditStore {
  append(event: CommandAuditEvent): void | Promise<void>;
  list(filter?: { commandId?: string; actor?: string; limit?: number }): CommandAuditEvent[] | Promise<CommandAuditEvent[]>;
}

/** Adapt an audit store to the executor policy hook without replacing authorization or approval. */
export function createAuditStorePolicy(store: CommandAuditStore): Pick<ExecutionPolicy, 'audit'> {
  return { audit: (event) => store.append(event) };
}

/** Bounded in-memory audit sink for local development and tests, not durable storage. */
export class InMemoryCommandAuditStore implements CommandAuditStore {
  readonly #events: CommandAuditEvent[] = [];
  constructor(private readonly maxEvents = 2_000) {
    if (!Number.isInteger(maxEvents) || maxEvents < 1) throw new CommandRegistryError('maxEvents harus bilangan bulat positif.', 'INVALID_AUDIT_LIMIT');
  }
  append(event: CommandAuditEvent): void {
    this.#events.push(structuredClone(event));
    if (this.#events.length > this.maxEvents) this.#events.splice(0, this.#events.length - this.maxEvents);
  }
  list(filter: { commandId?: string; actor?: string; limit?: number } = {}): CommandAuditEvent[] {
    const limit = filter.limit ?? 100;
    if (!Number.isInteger(limit) || limit < 1 || limit > 500) throw new CommandRegistryError('limit audit harus antara 1 dan 500.', 'INVALID_LIST_LIMIT');
    return this.#events.filter((event) =>
      (!filter.commandId || event.commandId === filter.commandId) &&
      (!filter.actor || event.actor === filter.actor),
    ).slice(-limit).reverse().map((event) => structuredClone(event));
  }
}


export { createProviderSignaturePayload, createProviderSignatureMessage, verifyProviderSignature } from './provider-trust.js';
export type { ProviderTrustKey, ProviderSignature, ProviderSignatureMetadata, ProviderTrustPolicy, ProviderVerificationResult } from './provider-trust.js';


export { SqlCommandAuditStore } from './sql-audit-store.js';
export type { CommandAuditSqlDriver, SqlCommandAuditStoreOptions } from './sql-audit-store.js';
