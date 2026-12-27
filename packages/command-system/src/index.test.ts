import { describe, expect, it, vi } from 'vitest';
import { CommandExecutor, CommandRegistry, CommandRegistryError, validateInput, validateManifest } from './index.js';
import type { CommandManifest } from './index.js';

const manifest = (overrides: Partial<CommandManifest> = {}): CommandManifest => ({
  id: 'quoravel.test.echo', name: 'test:echo', version: '1.0.0',
  description: 'Echo input for tests', domain: 'testing', owner: '@quoravel/test',
  input: { type: 'object', properties: { message: { type: 'string', minLength: 1 } }, required: ['message'], additionalProperties: false },
  risk: 'read', ...overrides,
});

describe('command manifest and schema', () => {
  it('rejects invalid manifests and unsafe physical commands without approval', () => {
    expect(validateManifest(manifest({ name: 'Bad Name' })).length).toBeGreaterThan(0);
    expect(validateManifest(manifest({ risk: 'physical' })).join(' ')).toContain('approval');
  });
  it('validates nested object input and rejects unknown properties', () => {
    expect(validateInput({ message: 'hello' }, manifest().input)).toEqual([]);
    expect(validateInput({ message: '', extra: true }, manifest().input).length).toBeGreaterThan(0);
  });
});

describe('CommandRegistry', () => {
  it('resolves aliases deterministically and unregisters commands', () => {
    const registry = new CommandRegistry();
    registry.register(manifest({ aliases: ['echo'] }), ({ message }) => ({ ok: true, data: message ?? null }));
    expect(registry.resolve('echo')?.manifest.name).toBe('test:echo');
    expect(registry.list()).toHaveLength(1);
    expect(registry.unregister('quoravel.test.echo')).toBe(true);
    expect(registry.resolve('echo')).toBeUndefined();
  });
  it('rejects duplicate names and aliases', () => {
    const registry = new CommandRegistry();
    registry.register(manifest(), () => ({ ok: true }));
    expect(() => registry.register(manifest({ id: 'other', name: 'other:echo', aliases: ['test:echo'] }), () => ({ ok: true })))
      .toThrowError(CommandRegistryError);
  });
});

describe('CommandExecutor', () => {
  it('denies by default and audits denied attempts', async () => {
    const registry = new CommandRegistry();
    registry.register(manifest(), () => ({ ok: true }));
    const audit = vi.fn();
    const result = await new CommandExecutor(registry).execute('test:echo', { message: 'hi' }, { policy: { audit } });
    expect(result.code).toBe('FORBIDDEN');
    expect(audit).toHaveBeenCalledWith(expect.objectContaining({ phase: 'denied' }));
  });
  it('plans without executing and requires approval for risky actions', async () => {
    const registry = new CommandRegistry();
    const handler = vi.fn(() => ({ ok: true }));
    registry.register(manifest({ risk: 'destructive', idempotent: false, approvalRequired: true }), handler);
    const executor = new CommandExecutor(registry);
    const plan = await executor.execute('test:echo', { message: 'delete?' }, { dryRun: true, policy: { authorize: () => true } });
    expect(plan.ok).toBe(true);
    expect(handler).not.toHaveBeenCalled();
    const denied = await executor.execute('test:echo', { message: 'delete?' }, { policy: { authorize: () => true } });
    expect(denied.code).toBe('APPROVAL_REQUIRED');
    const approved = await executor.execute('test:echo', { message: 'delete?' }, { policy: { authorize: () => true, approve: () => true } });
    expect(approved.ok).toBe(true);
    expect(handler).toHaveBeenCalledTimes(1);
  });
  it('passes cancellation signal to handlers', async () => {
    const registry = new CommandRegistry();
    registry.register(manifest(), (_input, context) => new Promise((resolve) => {
      context.signal.addEventListener('abort', () => resolve({ ok: false, code: 'ABORTED' }), { once: true });
    }));
    const controller = new AbortController();
    const pending = new CommandExecutor(registry).execute('test:echo', { message: 'wait' }, { signal: controller.signal, policy: { authorize: () => true } });
    controller.abort();
    expect((await pending).code).toBe('CANCELLED');
  });
  it('rejects invalid handler result envelopes', async () => {
    const registry = new CommandRegistry();
    registry.register(manifest(), () => null as never);
    const result = await new CommandExecutor(registry).execute('test:echo', { message: 'x' }, { policy: { authorize: () => true } });
    expect(result.code).toBe('HANDLER_ERROR');
  });
});


describe('provider, tool and device adapters', () => {
  it('registers and disposes a provider atomically', async () => {
    const registry = new CommandRegistry();
    const { registerProvider } = await import('./index.js');
    const provider = registerProvider(registry, {
      id: 'example.provider', version: '1.0.0',
      commands: [{ manifest: manifest({ id: 'example.provider.echo', name: 'example:echo', owner: 'example.provider' }), handler: () => ({ ok: true }) }],
    });
    expect(registry.resolve('example:echo')).toBeDefined();
    provider.dispose();
    provider.dispose();
    expect(registry.resolve('example:echo')).toBeUndefined();
  });

  it('routes tool calls through the policy-protected executor', async () => {
    const registry = new CommandRegistry();
    const { listCommandTools, executeCommandTool } = await import('./index.js');
    registry.register(manifest(), ({ message }) => ({ ok: true, data: message ?? null }));
    const executor = new CommandExecutor(registry);
    expect(listCommandTools(registry)[0]?.name).toBe('test:echo');
    const result = await executeCommandTool(executor, 'test:echo', { message: 'hello' }, { policy: { authorize: () => true } });
    expect(result.ok).toBe(true);
  });

  it('blocks unsafe device state and calls emergency stop on actuator failure', async () => {
    const { createInterlockedDeviceHandler } = await import('./index.js');
    const emergencyStop = vi.fn(async () => undefined);
    const blocked = createInterlockedDeviceHandler({ verifySafeState: async () => false, emergencyStop }, async () => ({ ok: true }));
    const context = { commandId: 'device.test', signal: new AbortController().signal, cwd: '.', metadata: {} };
    expect((await blocked({}, context)).code).toBe('INTERLOCK_BLOCKED');
    const failed = createInterlockedDeviceHandler({ verifySafeState: async () => true, emergencyStop }, async () => ({ ok: false, message: 'actuator fault' }));
    expect((await failed({}, context)).ok).toBe(false);
    expect(emergencyStop).toHaveBeenCalledWith('actuator fault');
  });
});
