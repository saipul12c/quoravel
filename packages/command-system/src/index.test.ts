import { describe, expect, it, vi } from 'vitest';
import { CommandExecutor, CommandRegistry, CommandRegistryError, SqlCommandAuditStore, validateInput, validateManifest, handleCommandApiRequest, planCommandIntent, createRemoteCommandHandler, createInterlockedDeviceHandler, registerProvider, CommandExecutionManager } from './index.js';
import type { CommandAuditSqlDriver, CommandManifest, JsonValue } from './index.js';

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

describe('schema definition validation', () => {
  const invalidSchemas: Array<[string, any]> = [
    ["unknown type", {"type":"unknown"}],
    ["properties on scalar", {"type":"string","properties":{}}],
    ["properties as array", {"type":"object","properties":[]}],
    ["required property missing", {"type":"object","required":["missing"]}],
    ["duplicate required keys", {"type":"object","properties":{"x":{"type":"string"}},"required":["x","x"]}],
    ["non-string required key", {"type":"object","required":[1]}],
    ["additionalProperties not boolean", {"type":"object","additionalProperties":"no"}],
    ["items on non-array", {"type":"string","items":{"type":"string"}}],
    ["negative minLength", {"type":"string","minLength":-1}],
    ["fractional maxLength", {"type":"string","maxLength":1.5}],
    ["reversed string bounds", {"type":"string","minLength":4,"maxLength":2}],
    ["invalid regex", {"type":"string","pattern":"["}],
    ["oversized regex", {"type":"string","pattern":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"}],
    ["duplicate enum values", {"type":"string","enum":["a","a"]}],
    ["object enum values", {"type":"object","enum":[{}]}],
    ["negative minItems", {"type":"array","minItems":-1}],
    ["reversed array bounds", {"type":"array","minItems":5,"maxItems":2}],
    ["non-finite numeric bound", {"type":"number","minimum":null}],
    ["reversed numeric bounds", {"type":"number","minimum":9,"maximum":2}],
    ["pattern on non-string", {"type":"integer","pattern":"^1$"}],
  ];
  it.each(invalidSchemas)('rejects %s', (_label, schema) => {
    expect(validateManifest(manifest({ input: schema as never })).length).toBeGreaterThan(0);
  });
  it('rejects cyclic schema objects', () => {
    const cyclic: any = { type: 'object', properties: {} };
    cyclic.properties.self = cyclic;
    expect(validateManifest(manifest({ input: cyclic })).join(' ')).toContain('siklik');
  });
  it('validates output schemas', () => {
    expect(validateManifest(manifest({ output: { type: 'object', required: ['absent'] } })).join(' ')).toContain('output.required');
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
  it('keeps registered schema snapshots immutable and independent from caller objects', () => {
    const registry = new CommandRegistry();
    const source = manifest();
    registry.register(source, () => ({ ok: true }));
    source.input.properties!.message!.minLength = 99;
    const registered = registry.resolve('test:echo')!;
    expect(registered.manifest.input.properties?.message?.minLength).toBe(1);
    expect(Object.isFrozen(registered.manifest.input)).toBe(true);
    expect(Object.isFrozen(registered.manifest.input.properties)).toBe(true);
  });
  it('rejects non-function handlers', () => {
    const registry = new CommandRegistry();
    expect(() => registry.register(manifest(), null as never)).toThrowError(CommandRegistryError);
  });
  it('rejects duplicate names and aliases', () => {
    const registry = new CommandRegistry();
    registry.register(manifest(), () => ({ ok: true }));
    expect(() => registry.register(manifest({ id: 'other', name: 'other:echo', aliases: ['test:echo'] }), () => ({ ok: true })))
      .toThrowError(CommandRegistryError);
  });
});

describe('JSON schema validation edge cases', () => {
  it('rejects inherited required properties and prototype-named unknown keys', () => {
    const inherited = Object.create({ message: 'inherited' }) as Record<string, unknown>;
    expect(validateInput(inherited, { type: 'object', properties: { message: { type: 'string' } }, required: ['message'], additionalProperties: false })).toContain('$.message: wajib diisi.');
    expect(validateInput({ toString: 'unexpected' }, { type: 'object', additionalProperties: false })).toContain('$.toString: properti tidak diizinkan.');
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
    let markStarted!: () => void;
    const started = new Promise<void>((resolve) => { markStarted = resolve; });
    registry.register(manifest(), (_input, context) => {
      markStarted();
      return new Promise((resolve) => context.signal.addEventListener('abort', () => resolve({ ok: false, code: 'ABORTED' }), { once: true }));
    });
    const controller = new AbortController();
    const pending = new CommandExecutor(registry).execute('test:echo', { message: 'wait' }, { signal: controller.signal, policy: { authorize: () => true } });
    await started;
    controller.abort();
    expect((await pending).code).toBe('CANCELLED');
  });
  it('contains authorization and approval policy callback failures as structured results', async () => {
    const registry = new CommandRegistry();
    const handler = vi.fn(() => ({ ok: true }));
    registry.register(manifest({ approvalRequired: true, risk: 'destructive', idempotent: false }), handler);
    const executor = new CommandExecutor(registry);
    const authorization = await executor.execute('test:echo', { message: 'policy' }, {
      policy: { authorize: () => { throw new Error('authorization backend offline'); } },
    });
    expect(authorization).toMatchObject({ ok: false, code: 'POLICY_ERROR', message: 'authorization backend offline' });
    const approval = await executor.execute('test:echo', { message: 'policy' }, {
      policy: { authorize: () => true, approve: () => { throw new Error('approval service offline'); } },
    });
    expect(approval).toMatchObject({ ok: false, code: 'POLICY_ERROR', message: 'approval service offline' });
    expect(handler).not.toHaveBeenCalled();
  });

  it('audits authorization and approval policy exceptions without invoking handlers', async () => {
    const registry = new CommandRegistry();
    const handler = vi.fn(() => ({ ok: true }));
    registry.register(manifest({ approvalRequired: true, risk: 'destructive', idempotent: false }), handler);
    const audit = vi.fn();
    const executor = new CommandExecutor(registry);
    const authorization = await executor.execute('test:echo', { message: 'policy' }, {
      policy: { authorize: () => { throw new Error('authorization unavailable'); }, audit },
    });
    expect(authorization.code).toBe('POLICY_ERROR');
    expect(audit).toHaveBeenCalledWith(expect.objectContaining({ phase: 'failed', message: expect.stringContaining('authorization unavailable') }));
    audit.mockClear();
    const approval = await executor.execute('test:echo', { message: 'policy' }, {
      policy: { authorize: () => true, approve: () => { throw new Error('approval unavailable'); }, audit },
    });
    expect(approval.code).toBe('POLICY_ERROR');
    expect(audit).toHaveBeenCalledWith(expect.objectContaining({ phase: 'failed', message: expect.stringContaining('approval unavailable') }));
    expect(handler).not.toHaveBeenCalled();
  });

  it('audits cancellation that is already signalled before authorization', async () => {
    const registry = new CommandRegistry();
    const handler = vi.fn(() => ({ ok: true }));
    registry.register(manifest(), handler);
    const controller = new AbortController();
    controller.abort();
    const audit = vi.fn();
    const result = await new CommandExecutor(registry).execute('test:echo', { message: 'cancelled' }, {
      signal: controller.signal, policy: { authorize: () => true, audit },
    });
    expect(result.code).toBe('CANCELLED');
    expect(audit).toHaveBeenCalledWith(expect.objectContaining({ phase: 'cancelled' }));
    expect(handler).not.toHaveBeenCalled();
  });

  it('contains audit callback failures on preflight outcomes', async () => {
    const registry = new CommandRegistry();
    registry.register(manifest(), () => ({ ok: true }));
    const invalid = await new CommandExecutor(registry).execute('test:echo', { message: '' }, {
      policy: { authorize: () => true, audit: () => { throw new Error('audit validation failed'); } },
    });
    expect(invalid).toMatchObject({ ok: false, code: 'AUDIT_FAILED', message: 'audit validation failed' });
    const denied = await new CommandExecutor(registry).execute('test:echo', { message: 'denied' }, {
      policy: { audit: () => { throw new Error('audit denial failed'); } },
    });
    expect(denied).toMatchObject({ ok: false, code: 'AUDIT_FAILED', message: 'audit denial failed' });
  });

  it('fails closed when the started audit callback rejects and never invokes the handler', async () => {
    const registry = new CommandRegistry();
    const handler = vi.fn(() => ({ ok: true }));
    registry.register(manifest({ timeoutMs: 5_000 }), handler);
    const audit = vi.fn(async (event: { phase: string }) => {
      if (event.phase === 'started') throw new Error('audit store unavailable');
    });
    const result = await new CommandExecutor(registry).execute('test:echo', { message: 'audit failure' }, {
      policy: { authorize: () => true, audit },
    });
    expect(result).toMatchObject({ ok: false, code: 'AUDIT_FAILED', message: 'audit store unavailable' });
    expect(handler).not.toHaveBeenCalled();
    expect(audit).toHaveBeenCalledTimes(1);
  });

  it('reports terminal audit callback failures without leaking them as rejected executor promises', async () => {
    const registry = new CommandRegistry();
    registry.register(manifest(), () => ({ ok: true }));
    const audit = vi.fn(async (event: { phase: string }) => {
      if (event.phase === 'succeeded') throw new Error('terminal audit unavailable');
    });
    const result = await new CommandExecutor(registry).execute('test:echo', { message: 'terminal audit' }, {
      policy: { authorize: () => true, audit,
      },
    });
    expect(result).toMatchObject({ ok: false, code: 'AUDIT_FAILED', message: 'terminal audit unavailable' });
    expect(audit.mock.calls.map(([event]) => event.phase)).toEqual(['started', 'succeeded']);
  });

  it('rejects invalid handler result envelopes', async () => {
    const registry = new CommandRegistry();
    registry.register(manifest(), () => null as never);
    const result = await new CommandExecutor(registry).execute('test:echo', { message: 'x' }, { policy: { authorize: () => true } });
    expect(result.code).toBe('HANDLER_ERROR');
  });  it('rejects invalid handler result envelopes', async () => {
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
  it('does not actuate if cancellation occurs during safety preflight', async () => {
    const { createInterlockedDeviceHandler } = await import('./index.js');
    const controller = new AbortController();
    let release!: (safe: boolean) => void;
    const preflight = new Promise<boolean>((resolve) => { release = resolve; });
    const actuate = vi.fn(async () => ({ ok: true }));
    const stop = vi.fn(async () => undefined);
    const handler = createInterlockedDeviceHandler({ verifySafeState: () => preflight, emergencyStop: stop }, actuate);
    const pending = handler({}, { commandId: 'device.preflight', signal: controller.signal, cwd: '.', metadata: {} });
    controller.abort();
    release(true);
    expect((await pending).code).toBe('CANCELLED');
    expect(actuate).not.toHaveBeenCalled();
    expect(stop).not.toHaveBeenCalled();
  });

  it('requests emergency stop when cancellation arrives during actuation', async () => {
    const { createInterlockedDeviceHandler } = await import('./index.js');
    const controller = new AbortController();
    let release!: () => void;
    const actuation = new Promise<void>((resolve) => { release = resolve; });
    const stop = vi.fn(async () => undefined);
    const handler = createInterlockedDeviceHandler(
      { verifySafeState: async () => true, emergencyStop: stop },
      async () => { await actuation; return { ok: true }; },
    );
    const pending = handler({}, { commandId: 'device.cancel', signal: controller.signal, cwd: '.', metadata: {} });
    await Promise.resolve();
    controller.abort();
    release();
    expect((await pending).code).toBe('CANCELLED');
    expect(stop).toHaveBeenCalledTimes(1);
  });

  it('reports emergency-stop failures without retrying the failed stop operation', async () => {
    const { createInterlockedDeviceHandler } = await import('./index.js');
    const stop = vi.fn(async () => { throw new Error('stop relay offline'); });
    const handler = createInterlockedDeviceHandler(
      { verifySafeState: async () => true, emergencyStop: stop },
      async () => ({ ok: false, message: 'motor fault' }),
    );
    const result = await handler({}, { commandId: 'device.stop-failure', signal: new AbortController().signal, cwd: '.', metadata: {} });
    expect(result.code).toBe('EMERGENCY_STOP_FAILED');
    expect(stop).toHaveBeenCalledTimes(1);
  });

  it('rejects providers without commands before mutating the registry', async () => {
    const { registerProvider } = await import('./index.js');
    const registry = new CommandRegistry();
    expect(() => registerProvider(registry, { id: 'example.empty', version: '1.0.0', commands: [] })).toThrowError(CommandRegistryError);
    expect(registry.list()).toHaveLength(0);
  });

});


describe('HTTP and natural-language adapters', () => {
  it('lists commands and executes only through server policy', async () => {
    const { handleCommandApiRequest } = await import('./index.js');
    const registry = new CommandRegistry();
    registry.register(manifest(), ({ message }) => ({ ok: true, data: message ?? null }));
    const executor = new CommandExecutor(registry);
    expect((await handleCommandApiRequest(registry, executor, { method: 'GET', path: '/commands' })).status).toBe(200);
    const denied = await handleCommandApiRequest(registry, executor, { method: 'POST', path: '/commands/test%3Aecho/execute', body: '{"message":"hi"}' });
    expect(denied.status).toBe(403);
    const allowed = await handleCommandApiRequest(registry, executor, { method: 'POST', path: '/commands/test%3Aecho/execute', body: '{"message":"hi"}', actor: 'tester' }, { policy: { authorize: () => true } });
    expect(allowed.status).toBe(200);
  });
  it('rejects oversized and malformed API payloads', async () => {
    const { handleCommandApiRequest } = await import('./index.js');
    const registry = new CommandRegistry();
    const executor = new CommandExecutor(registry);
    expect((await handleCommandApiRequest(registry, executor, { method: 'POST', path: '/commands/test%3Aecho/execute', body: '"123456789"' }, { maxBodyBytes: 3 })).status).toBe(413);
    expect((await handleCommandApiRequest(registry, executor, { method: 'POST', path: '/commands/test%3Aecho/execute', body: '{' })).status).toBe(400);
  });
  it('turns natural-language requests into plans, never automatic execution', async () => {
    const { planCommandIntent } = await import('./index.js');
    const registry = new CommandRegistry();
    const handler = vi.fn(() => ({ ok: true }));
    registry.register(manifest(), handler);
    const result = await planCommandIntent(registry, new CommandExecutor(registry), {
      resolve: async () => ({ commandName: 'test:echo', input: { message: 'hello' }, confidence: 0.95 }),
    }, 'echo hello', { policy: { authorize: () => true } });
    expect(result.ok).toBe(true);
    expect(handler).not.toHaveBeenCalled();
  });
});


describe('asynchronous API admission controls', () => {
  it('rejects invalid command input before creating a managed execution', async () => {
    const { handleCommandApiRequest, CommandExecutionManager } = await import('./index.js');
    const registry = new CommandRegistry();
    registry.register(manifest(), () => ({ ok: true }));
    const executor = new CommandExecutor(registry);
    const manager = new CommandExecutionManager(executor);
    const response = await handleCommandApiRequest(registry, executor, {
      method: 'POST', path: '/commands/test%3Aecho/start', actor: 'alice', body: '{}',
    }, { executionManager: manager, policy: { authorize: () => true } });
    expect(response.status).toBe(422);
    expect(manager.list()).toHaveLength(0);
  });

  it('maps global and per-actor capacity exhaustion to HTTP 429', async () => {
    const { handleCommandApiRequest, CommandExecutionManager } = await import('./index.js');
    const registry = new CommandRegistry();
    registry.register(manifest(), (_input, context) => new Promise((resolve) =>
      context.signal.addEventListener('abort', () => resolve({ ok: false, code: 'CANCELLED' }), { once: true }),
    ));
    const executor = new CommandExecutor(registry);
    const manager = new CommandExecutionManager(executor, { maxActive: 1, maxActivePerActor: 1 });
    const options = { executionManager: manager, policy: { authorize: () => true } };
    const first = await handleCommandApiRequest(registry, executor, {
      method: 'POST', path: '/commands/test%3Aecho/start', actor: 'alice', body: '{"message":"first"}',
    }, options);
    const second = await handleCommandApiRequest(registry, executor, {
      method: 'POST', path: '/commands/test%3Aecho/start', actor: 'bob', body: '{"message":"second"}',
    }, options);
    expect(first.status).toBe(202);
    expect(second.status).toBe(429);
    manager.cancelAll('test cleanup');
  });

  it('returns 404 for malformed command path encoding', async () => {
    const { handleCommandApiRequest } = await import('./index.js');
    const registry = new CommandRegistry();
    const executor = new CommandExecutor(registry);
    const response = await handleCommandApiRequest(registry, executor, {
      method: 'GET', path: '/commands/%E0%A4%A',
    });
    expect(response.status).toBe(400);
  });
});

describe('managed command execution tracking', () => {
  it('tracks completion and returns defensive status snapshots', async () => {
    const registry = new CommandRegistry();
    registry.register(manifest(), () => ({ ok: true, data: { message: 'done' } }));
    const { CommandExecutionManager } = await import('./index.js');
    const manager = new CommandExecutionManager(new CommandExecutor(registry));
    const started = manager.start('test:echo', { message: 'run' }, { policy: { authorize: () => true } });
    expect(started.status).toBe('running');
    expect(manager.get(started.id)?.commandName).toBe('test:echo');
    await new Promise((resolve) => setTimeout(resolve, 0));
    const completed = manager.get(started.id);
    expect(completed?.status).toBe('succeeded');
    expect(completed?.result?.ok).toBe(true);
    if (completed?.result?.data && typeof completed.result.data === 'object' && !Array.isArray(completed.result.data)) {
      (completed.result.data as Record<string, JsonValue>).message = 'tampered';
    }
    expect((manager.get(started.id)?.result?.data as { message: string }).message).toBe('done');
  });

  it('cancels running work and rejects repeated or unknown cancellation', async () => {
    const registry = new CommandRegistry();
    let markStarted!: () => void;
    const started = new Promise<void>((resolve) => { markStarted = resolve; });
    registry.register(manifest(), (_input, context) => {
      markStarted();
      return new Promise((resolve) => context.signal.addEventListener('abort', () => resolve({ ok: false, code: 'ABORTED' }), { once: true }));
    });
    const { CommandExecutionManager } = await import('./index.js');
    const manager = new CommandExecutionManager(new CommandExecutor(registry));
    const execution = manager.start('test:echo', { message: 'wait' }, { policy: { authorize: () => true } });
    await started;
    expect(manager.cancel(execution.id)).toBe(true);
    expect(manager.cancel(execution.id)).toBe(false);
    expect(manager.cancel('missing')).toBe(false);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(manager.get(execution.id)?.status).toBe('cancelled');
  });

  it('bounds retained history without evicting active executions', async () => {
    const registry = new CommandRegistry();
    registry.register(manifest(), () => ({ ok: true }));
    const { CommandExecutionManager } = await import('./index.js');
    const manager = new CommandExecutionManager(new CommandExecutor(registry), { maxRecords: 1 });
    const first = manager.start('test:echo', { message: 'one' }, { policy: { authorize: () => true } });
    await new Promise((resolve) => setTimeout(resolve, 0));
    const second = manager.start('test:echo', { message: 'two' }, { policy: { authorize: () => true } });
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(manager.get(first.id)).toBeUndefined();
    expect(manager.get(second.id)?.status).toBe('succeeded');
    expect(manager.list()).toHaveLength(1);
    expect(() => new CommandExecutionManager(new CommandExecutor(registry), { maxRecords: 0 })).toThrow();
  });
});


describe('managed execution cancellation races', () => {
  it('does not start a handler when cancellation occurs during async authorization', async () => {
    const registry = new CommandRegistry();
    const handler = vi.fn(() => ({ ok: true }));
    registry.register(manifest(), handler);
    const { CommandExecutionManager } = await import('./index.js');
    let releaseAuthorization!: (allowed: boolean) => void;
    const authorization = new Promise<boolean>((resolve) => { releaseAuthorization = resolve; });
    const manager = new CommandExecutionManager(new CommandExecutor(registry));
    const execution = manager.start('test:echo', { message: 'wait' }, {
      policy: { authorize: () => authorization },
    });
    expect(manager.cancel(execution.id)).toBe(true);
    releaseAuthorization(true);
    await vi.waitFor(() => expect(manager.get(execution.id)?.status).toBe('cancelled'));
    expect(handler).not.toHaveBeenCalled();
    expect(manager.get(execution.id)?.result?.code).toBe('CANCELLED');
  });
});


describe('execution ownership, waiting and audit storage', () => {
  it('isolates execution status and cancellation by actor', async () => {
    const registry = new CommandRegistry();
    let entered!: () => void;
    const started = new Promise<void>((resolve) => { entered = resolve; });
    registry.register(manifest(), (_input, context) => {
      entered();
      return new Promise((resolve) => context.signal.addEventListener('abort', () => resolve({ ok: false, code: 'CANCELLED' }), { once: true }));
    });
    const { CommandExecutionManager } = await import('./index.js');
    const manager = new CommandExecutionManager(new CommandExecutor(registry));
    const execution = manager.start('test:echo', { message: 'private' }, { actor: 'alice', policy: { authorize: () => true } });
    await started;
    expect(manager.get(execution.id, 'bob')).toBeUndefined();
    expect(manager.list({ actor: 'bob' })).toHaveLength(0);
    expect(manager.cancel(execution.id, 'wrong actor', 'bob')).toBe(false);
    expect(manager.cancel(execution.id, 'owner cancel', 'alice')).toBe(true);
    expect((await manager.waitFor(execution.id, { actor: 'alice' }))?.status).toBe('cancelled');
  });

  it('supports status filters, bounded list limits and rejects invalid limits', async () => {
    const registry = new CommandRegistry();
    registry.register(manifest(), () => ({ ok: true }));
    const { CommandExecutionManager } = await import('./index.js');
    const manager = new CommandExecutionManager(new CommandExecutor(registry));
    manager.start('test:echo', { message: 'one' }, { actor: 'alice', policy: { authorize: () => true } });
    await vi.waitFor(() => expect(manager.list({ status: 'succeeded' })).toHaveLength(1));
    expect(manager.list({ actor: 'alice', status: 'succeeded', limit: 1 })).toHaveLength(1);
    expect(() => manager.list({ limit: 501 })).toThrowError(CommandRegistryError);
  });

  it('returns a terminal snapshot immediately from waitFor and times out with current state', async () => {
    const registry = new CommandRegistry();
    registry.register(manifest(), () => ({ ok: true }));
    const { CommandExecutionManager } = await import('./index.js');
    const manager = new CommandExecutionManager(new CommandExecutor(registry));
    const execution = manager.start('test:echo', { message: 'fast' }, { policy: { authorize: () => true } });
    const completed = await manager.waitFor(execution.id, { timeoutMs: 1000 });
    expect(completed?.status).toBe('succeeded');
    expect(await manager.waitFor('missing')).toBeUndefined();
    await expect(manager.waitFor(execution.id, { timeoutMs: 0 })).rejects.toThrowError(CommandRegistryError);
  });

  it('stores defensive audit copies, filters events and bounds retention', async () => {
    const { InMemoryCommandAuditStore } = await import('./index.js');
    const store = new InMemoryCommandAuditStore(2);
    const first = { commandId: 'one', commandName: 'one', actor: 'alice', phase: 'started' as const, timestamp: '2026-01-01T00:00:00.000Z', risk: 'read' as const };
    store.append(first);
    first.commandName = 'tampered';
    store.append({ ...first, commandId: 'two' });
    store.append({ ...first, commandId: 'three' });
    expect(store.list()).toHaveLength(2);
    expect(store.list({ commandId: 'two' })[0]?.commandId).toBe('two');
    expect(store.list({ actor: 'bob' })).toHaveLength(0);
    const result = store.list();
    result[0]!.commandName = 'mutated';
    expect(store.list()[0]?.commandName).toBe('tampered');
    expect(() => new InMemoryCommandAuditStore(0)).toThrowError(CommandRegistryError);
    expect(() => store.list({ limit: 501 })).toThrowError(CommandRegistryError);
  });
});

describe('managed execution HTTP endpoints', () => {
  it('starts, lists, reads and cancels only the authenticated actor execution', async () => {
    const { handleCommandApiRequest, CommandExecutionManager } = await import('./index.js');
    const registry = new CommandRegistry();
    registry.register(manifest(), (_input, context) => new Promise((resolve) =>
      context.signal.addEventListener('abort', () => resolve({ ok: false, code: 'CANCELLED' }), { once: true }),
    ));
    const executor = new CommandExecutor(registry);
    const manager = new CommandExecutionManager(executor);
    const options = { executionManager: manager, policy: { authorize: () => true } };
    expect((await handleCommandApiRequest(registry, executor, { method: 'GET', path: '/executions' }, options)).status).toBe(401);
    expect((await handleCommandApiRequest(registry, executor, { method: 'POST', path: '/commands/test%3Aecho/start', actor: 'alice', body: '{"message":"run"}' }, options)).status).toBe(202);
    const execution = manager.list({ actor: 'alice' })[0]!;
    expect((await handleCommandApiRequest(registry, executor, { method: 'GET', path: '/executions', actor: 'alice' }, options)).status).toBe(200);
    expect((await handleCommandApiRequest(registry, executor, { method: 'GET', path: `/executions/${execution.id}`, actor: 'bob' }, options)).status).toBe(404);
    expect((await handleCommandApiRequest(registry, executor, { method: 'POST', path: `/executions/${execution.id}/cancel`, actor: 'bob' }, options)).status).toBe(404);
    expect((await handleCommandApiRequest(registry, executor, { method: 'POST', path: `/executions/${execution.id}/cancel`, actor: 'alice' }, options)).status).toBe(202);
    await vi.waitFor(() => expect(manager.get(execution.id, 'alice')?.status).toBe('cancelled'));
  });

  it('returns explicit unavailable and method errors instead of silently accepting routes', async () => {
    const { handleCommandApiRequest } = await import('./index.js');
    const registry = new CommandRegistry();
    const executor = new CommandExecutor(registry);
    expect((await handleCommandApiRequest(registry, executor, { method: 'POST', path: '/commands/x/start', actor: 'alice' })).status).toBe(503);
    expect((await handleCommandApiRequest(registry, executor, { method: 'DELETE' as never, path: '/executions' })).status).toBe(401);
    expect((await handleCommandApiRequest(registry, executor, { method: 'GET', path: '/executions' }, { executionManager: new (await import('./index.js')).CommandExecutionManager(executor) })).status).toBe(401);
  });
});


describe('concurrent execution observers', () => {
  it('resolves every waiter when one execution reaches a terminal state', async () => {
    const registry = new CommandRegistry();
    let entered!: () => void;
    let release!: () => void;
    const started = new Promise<void>((resolve) => { entered = resolve; });
    const gate = new Promise<void>((resolve) => { release = resolve; });
    registry.register(manifest(), async () => {
      entered();
      await gate;
      return { ok: true, data: 'finished' };
    });
    const { CommandExecutionManager } = await import('./index.js');
    const manager = new CommandExecutionManager(new CommandExecutor(registry));
    const execution = manager.start('test:echo', { message: 'shared' }, { actor: 'owner', policy: { authorize: () => true } });
    const observers = [
      manager.waitFor(execution.id, { actor: 'owner', timeoutMs: 1000 }),
      manager.waitFor(execution.id, { actor: 'owner', timeoutMs: 1000 }),
      manager.waitFor(execution.id, { actor: 'owner', timeoutMs: 1000 }),
    ];
    await started;
    release();
    const completed = await Promise.all(observers);
    expect(completed.every((snapshot) => snapshot?.status === 'succeeded')).toBe(true);
  });
});

describe('execution capacity and audit policy integration', () => {
  it('enforces global and per-actor active execution limits without evicting active work', async () => {
    const registry = new CommandRegistry();
    registry.register(manifest(), (_input, context) => new Promise((resolve) =>
      context.signal.addEventListener('abort', () => resolve({ ok: false, code: 'CANCELLED' }), { once: true }),
    ));
    const { CommandExecutionManager } = await import('./index.js');
    const manager = new CommandExecutionManager(new CommandExecutor(registry), { maxRecords: 2, maxActive: 2, maxActivePerActor: 1 });
    const first = manager.start('test:echo', { message: 'one' }, { actor: 'alice', policy: { authorize: () => true } });
    expect(() => manager.start('test:echo', { message: 'two' }, { actor: 'alice', policy: { authorize: () => true } })).toThrowError(/actor/);
    const second = manager.start('test:echo', { message: 'three' }, { actor: 'bob', policy: { authorize: () => true } });
    expect(() => manager.start('test:echo', { message: 'four' }, { actor: 'carol', policy: { authorize: () => true } })).toThrowError(/global/);
    expect(manager.list().map((item) => item.id)).toContain(first.id);
    expect(manager.list().map((item) => item.id)).toContain(second.id);
    expect(manager.cancelAll('test shutdown')).toBe(2);
    await vi.waitFor(() => expect(manager.list({ status: 'cancelled' })).toHaveLength(2));
  });

  it('rejects invalid active capacity settings', async () => {
    const registry = new CommandRegistry();
    const { CommandExecutionManager } = await import('./index.js');
    expect(() => new CommandExecutionManager(new CommandExecutor(registry), { maxActive: 2, maxActivePerActor: 3 })).toThrowError(CommandRegistryError);
  });

  it('composes audit store policy with explicit authorization and approval', async () => {
    const { InMemoryCommandAuditStore, createAuditStorePolicy } = await import('./index.js');
    const store = new InMemoryCommandAuditStore();
    const registry = new CommandRegistry();
    registry.register(manifest(), () => ({ ok: true }));
    const result = await new CommandExecutor(registry).execute('test:echo', { message: 'audited' }, {
      actor: 'auditor',
      policy: { authorize: () => true, ...createAuditStorePolicy(store) },
    });
    expect(result.ok).toBe(true);
    expect(store.list({ actor: 'auditor' }).map((event) => event.phase)).toEqual(['succeeded', 'started']);
  });
});


describe('provider lifecycle hardening matrix', () => {
  it.each([
    ['blank provider id', '   ', '1.0.0'],
    ['invalid provider version', 'example.invalid-version', 'v1'],
    ['invalid semver core', 'example.invalid-core', '1.0'],
  ])('rejects %s without registering commands', async (_label, id, version) => {
    const { registerProvider } = await import('./index.js');
    const registry = new CommandRegistry();
    expect(() => registerProvider(registry, {
      id, version,
      commands: [{ manifest: manifest({ id: 'provider.test.command', name: 'provider:test', owner: id }), handler: () => ({ ok: true }) }],
    })).toThrowError(CommandRegistryError);
    expect(registry.list()).toHaveLength(0);
  });

  it('rejects provider owner mismatch before registry mutation', async () => {
    const { registerProvider } = await import('./index.js');
    const registry = new CommandRegistry();
    expect(() => registerProvider(registry, {
      id: 'example.owner', version: '1.0.0',
      commands: [{ manifest: manifest({ id: 'provider.owner.command', name: 'provider:owner', owner: 'someone-else' }), handler: () => ({ ok: true }) }],
    })).toThrowError(/Owner manifest/);
    expect(registry.list()).toHaveLength(0);
  });

  it('rolls back all provider registrations when aliases collide inside the provider batch', async () => {
    const { registerProvider } = await import('./index.js');
    const registry = new CommandRegistry();
    expect(() => registerProvider(registry, {
      id: 'example.aliases', version: '1.0.0',
      commands: [
        { manifest: manifest({ id: 'provider.alias.one', name: 'provider:one', aliases: ['provider:shared'], owner: 'example.aliases' }), handler: () => ({ ok: true }) },
        { manifest: manifest({ id: 'provider.alias.two', name: 'provider:two', aliases: ['provider:shared'], owner: 'example.aliases' }), handler: () => ({ ok: true }) },
      ],
    })).toThrowError(CommandRegistryError);
    expect(registry.list()).toHaveLength(0);
  });

  it('keeps disposal correct if callers mutate the returned command id array', async () => {
    const { registerProvider } = await import('./index.js');
    const registry = new CommandRegistry();
    const registration = registerProvider(registry, {
      id: 'example.mutable', version: '1.0.0',
      commands: [{ manifest: manifest({ id: 'provider.mutable.command', name: 'provider:mutable', owner: 'example.mutable' }), handler: () => ({ ok: true }) }],
    });
    registration.commandIds.push('foreign.command');
    registration.dispose();
    expect(registry.resolve('provider:mutable')).toBeUndefined();
  });
});

describe('managed execution lifecycle edge cases', () => {
  it('cancelAll can be scoped to one actor and is idempotent', async () => {
    const registry = new CommandRegistry();
    registry.register(manifest(), (_input, context) => new Promise((resolve) =>
      context.signal.addEventListener('abort', () => resolve({ ok: false, code: 'CANCELLED' }), { once: true }),
    ));
    const { CommandExecutionManager } = await import('./index.js');
    const manager = new CommandExecutionManager(new CommandExecutor(registry));
    const alice = manager.start('test:echo', { message: 'a' }, { actor: 'alice', policy: { authorize: () => true } });
    const bob = manager.start('test:echo', { message: 'b' }, { actor: 'bob', policy: { authorize: () => true } });
    expect(manager.cancelAll('actor shutdown', 'alice')).toBe(1);
    expect(manager.cancelAll('actor shutdown', 'alice')).toBe(0);
    expect(manager.get(alice.id, 'alice')?.status).toBe('running');
    expect(manager.get(bob.id, 'bob')?.status).toBe('running');
    expect(manager.cancel(bob.id, 'test cleanup', 'bob')).toBe(true);
    await vi.waitFor(() => {
      expect(manager.get(alice.id, 'alice')?.status).toBe('cancelled');
      expect(manager.get(bob.id, 'bob')?.status).toBe('cancelled');
    });
  });

  it('waitFor returns undefined for a mismatched actor and current running state on timeout', async () => {
    const registry = new CommandRegistry();
    registry.register(manifest(), (_input, context) => new Promise((resolve) =>
      context.signal.addEventListener('abort', () => resolve({ ok: false, code: 'CANCELLED' }), { once: true }),
    ));
    const { CommandExecutionManager } = await import('./index.js');
    const manager = new CommandExecutionManager(new CommandExecutor(registry));
    const execution = manager.start('test:echo', { message: 'wait' }, { actor: 'alice', policy: { authorize: () => true } });
    expect(await manager.waitFor(execution.id, { actor: 'bob', timeoutMs: 10 })).toBeUndefined();
    expect((await manager.waitFor(execution.id, { actor: 'alice', timeoutMs: 5 }))?.status).toBe('running');
    manager.cancel(execution.id, 'cleanup', 'alice');
    await manager.waitFor(execution.id, { actor: 'alice' });
  });

  it('never prunes active executions to satisfy terminal history retention', async () => {
    const registry = new CommandRegistry();
    registry.register(manifest(), (_input, context) => new Promise((resolve) =>
      context.signal.addEventListener('abort', () => resolve({ ok: false, code: 'CANCELLED' }), { once: true }),
    ));
    const { CommandExecutionManager } = await import('./index.js');
    const manager = new CommandExecutionManager(new CommandExecutor(registry), { maxRecords: 1, maxActive: 3, maxActivePerActor: 3 });
    const first = manager.start('test:echo', { message: 'first' });
    const second = manager.start('test:echo', { message: 'second' });
    expect(manager.get(first.id)).toBeDefined();
    expect(manager.get(second.id)).toBeDefined();
    manager.cancelAll();
    await vi.waitFor(() => expect(manager.list({ status: 'cancelled' })).toHaveLength(1));
    expect(manager.list()).toHaveLength(1);
  });
});


describe('provider signing and trust policy', () => {
  it('verifies a signed provider manifest and returns a stable digest', async () => {
    const { generateKeyPairSync, sign } = await import('node:crypto');
    const { createProviderSignatureMessage, verifyProviderSignature } = await import('./index.js');
    const { privateKey, publicKey } = generateKeyPairSync('ed25519');
    const provider = {
      id: 'trusted.vendor', version: '1.2.0',
      commands: [{ manifest: manifest({ id: 'trusted.vendor.echo', name: 'trusted:echo', owner: 'trusted.vendor' }), handler: () => ({ ok: true }) }],
    };
    const signedAt = '2026-12-29T00:00:00.000Z';
    const signature = { algorithm: 'ed25519' as const, keyId: 'release-2026', signedAt, signature: sign(null, Buffer.from(createProviderSignatureMessage(provider, { algorithm: 'ed25519', keyId: 'release-2026', signedAt })), privateKey).toString('base64') };
    const result = verifyProviderSignature(provider, signature, {
      keys: [{ keyId: 'release-2026', publicKeyPem: publicKey.export({ type: 'spki', format: 'pem' }).toString(), allowedProviders: ['trusted.vendor'] }],
      now: () => new Date('2026-12-29T01:00:00.000Z'),
    });
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.payloadDigest).toMatch(/^[a-f0-9]{64}$/);
  });

  it('rejects unknown, revoked and provider-scoped-out keys', async () => {
    const { generateKeyPairSync, sign } = await import('node:crypto');
    const { createProviderSignatureMessage, verifyProviderSignature } = await import('./index.js');
    const { privateKey, publicKey } = generateKeyPairSync('ed25519');
    const provider = { id: 'vendor.one', version: '1.0.0', commands: [{ manifest: manifest({ id: 'vendor.one.echo', name: 'vendor:echo', owner: 'vendor.one' }), handler: () => ({ ok: true }) }] };
    const signature = { algorithm: 'ed25519' as const, keyId: 'key', signedAt: '2026-12-29T00:00:00.000Z', signature: sign(null, Buffer.from(createProviderSignatureMessage(provider, { algorithm: 'ed25519', keyId: 'key', signedAt: '2026-12-29T00:00:00.000Z' })), privateKey).toString('base64') };
    const key = { keyId: 'key', publicKeyPem: publicKey.export({ type: 'spki', format: 'pem' }).toString() };
    const policy = { now: () => new Date('2026-12-29T01:00:00.000Z') };
    expect(verifyProviderSignature(provider, signature, { ...policy, keys: [] })).toMatchObject({ ok: false, code: 'UNKNOWN_KEY' });
    expect(verifyProviderSignature(provider, signature, { ...policy, keys: [{ ...key, revoked: true }] })).toMatchObject({ ok: false, code: 'REVOKED_KEY' });
    expect(verifyProviderSignature(provider, signature, { ...policy, keys: [{ ...key, allowedProviders: ['vendor.two'] }] })).toMatchObject({ ok: false, code: 'PROVIDER_NOT_ALLOWED' });
  });

  it('rejects tampered manifests, expired keys, future signatures and stale signatures', async () => {
    const { generateKeyPairSync, sign } = await import('node:crypto');
    const { createProviderSignatureMessage, verifyProviderSignature } = await import('./index.js');
    const { privateKey, publicKey } = generateKeyPairSync('ed25519');
    const provider = { id: 'vendor.secure', version: '1.0.0', commands: [{ manifest: manifest({ id: 'vendor.secure.echo', name: 'secure:echo', owner: 'vendor.secure' }), handler: () => ({ ok: true }) }] };
    const signature = { algorithm: 'ed25519' as const, keyId: 'key', signedAt: '2026-12-29T00:00:00.000Z', signature: sign(null, Buffer.from(createProviderSignatureMessage(provider, { algorithm: 'ed25519', keyId: 'key', signedAt: '2026-12-29T00:00:00.000Z' })), privateKey).toString('base64') };
    const key = { keyId: 'key', publicKeyPem: publicKey.export({ type: 'spki', format: 'pem' }).toString() };
    const now = () => new Date('2026-12-29T02:00:00.000Z');
    const tampered = { ...provider, version: '2.0.0' };
    expect(verifyProviderSignature(tampered, signature, { keys: [key], now })).toMatchObject({ ok: false, code: 'INVALID_SIGNATURE' });
    expect(verifyProviderSignature(provider, signature, { keys: [{ ...key, notAfter: '2026-12-29T01:00:00.000Z' }], now })).toMatchObject({ ok: false, code: 'KEY_EXPIRED' });
    expect(verifyProviderSignature(provider, { ...signature, signedAt: '2026-12-29T03:00:00.000Z' }, { keys: [key], now })).toMatchObject({ ok: false, code: 'SIGNATURE_FROM_FUTURE' });
    expect(verifyProviderSignature(provider, signature, { keys: [key], now, maxSignatureAgeMs: 60 * 60 * 1000 })).toMatchObject({ ok: false, code: 'SIGNATURE_TOO_OLD' });
  });

  it('canonicalizes manifest property ordering and rejects malformed trust metadata', async () => {
    const { createProviderSignaturePayload, verifyProviderSignature } = await import('./index.js');
    const first = { id: 'vendor.canonical', version: '1.0.0', commands: [{ manifest: manifest({ id: 'vendor.canonical.echo', name: 'canonical:echo', owner: 'vendor.canonical', input: { type: 'object', properties: { z: { type: 'string' }, a: { type: 'number' } } } }), handler: () => ({ ok: true }) }] };
    const second = { ...first, commands: [{ ...first.commands[0]!, manifest: { ...first.commands[0]!.manifest, input: { type: 'object' as const, properties: { a: { type: 'number' as const }, z: { type: 'string' as const } } } } }] };
    expect(createProviderSignaturePayload(first)).toBe(createProviderSignaturePayload(second));
    expect(verifyProviderSignature(first, {} as never, { keys: [] })).toMatchObject({ ok: false, code: 'INVALID_SIGNATURE' });
    expect(verifyProviderSignature(first, {} as never, { keys: [], maxSignatureAgeMs: 0 })).toMatchObject({ ok: false, code: 'INVALID_TRUST_POLICY' });
  });

  it('fails closed for malformed trusted-key metadata and throwing clocks', async () => {
    const { generateKeyPairSync, sign } = await import('node:crypto');
    const { createProviderSignatureMessage, verifyProviderSignature } = await import('./index.js');
    const { privateKey, publicKey } = generateKeyPairSync('ed25519');
    const provider = { id: 'vendor.policy', version: '1.0.0', commands: [{ manifest: manifest({ id: 'vendor.policy.echo', name: 'policy:echo', owner: 'vendor.policy' }), handler: () => ({ ok: true }) }] };
    const signedAt = '2026-12-29T00:00:00.000Z';
    const signature = { algorithm: 'ed25519' as const, keyId: 'policy-key', signedAt, signature: sign(null, Buffer.from(createProviderSignatureMessage(provider, { algorithm: 'ed25519', keyId: 'policy-key', signedAt })), privateKey).toString('base64') };
    const key = { keyId: 'policy-key', publicKeyPem: publicKey.export({ type: 'spki', format: 'pem' }).toString() };
    const now = () => new Date('2026-12-29T01:00:00.000Z');
    expect(verifyProviderSignature(provider, signature, { keys: [null as never], now })).toMatchObject({ ok: false, code: 'INVALID_TRUST_POLICY' });
    expect(verifyProviderSignature(provider, signature, { keys: [{ ...key, allowedProviders: 'vendor.policy' } as never], now })).toMatchObject({ ok: false, code: 'INVALID_TRUST_POLICY' });
    expect(verifyProviderSignature(provider, signature, { keys: [key], now: () => { throw new Error('clock unavailable'); } })).toMatchObject({ ok: false, code: 'INVALID_TRUST_POLICY' });
    expect(verifyProviderSignature(provider, signature, { keys: [{ ...key, notBefore: '2026-12-30T00:00:00.000Z', notAfter: '2026-12-28T00:00:00.000Z' }], now })).toMatchObject({ ok: false, code: 'INVALID_TRUST_POLICY' });
    expect(verifyProviderSignature(provider, { ...signature, keyId: '   ' }, { keys: [key], now })).toMatchObject({ ok: false, code: 'INVALID_SIGNATURE' });
  });

  it('rejects empty expiry metadata and non-canonical Ed25519 signature encodings', async () => {
    const { generateKeyPairSync, sign } = await import('node:crypto');
    const { createProviderSignatureMessage, verifyProviderSignature } = await import('./index.js');
    const { privateKey, publicKey } = generateKeyPairSync('ed25519');
    const provider = { id: 'vendor.encoding', version: '1.0.0', commands: [{ manifest: manifest({ id: 'vendor.encoding.echo', name: 'encoding:echo', owner: 'vendor.encoding' }), handler: () => ({ ok: true }) }] };
    const signedAt = '2026-12-29T00:00:00.000Z';
    const signature = { algorithm: 'ed25519' as const, keyId: 'encoding-key', signedAt, signature: sign(null, Buffer.from(createProviderSignatureMessage(provider, { algorithm: 'ed25519', keyId: 'encoding-key', signedAt })), privateKey).toString('base64') };
    const policy = { keys: [{ keyId: 'encoding-key', publicKeyPem: publicKey.export({ type: 'spki', format: 'pem' }).toString() }], now: () => new Date('2026-12-29T01:00:00.000Z') };
    expect(verifyProviderSignature(provider, { ...signature, expiresAt: '' }, policy)).toMatchObject({ ok: false, code: 'INVALID_SIGNATURE' });
    expect(verifyProviderSignature(provider, { ...signature, signature: 'AA==' }, policy)).toMatchObject({ ok: false, code: 'INVALID_SIGNATURE' });
  });
});


describe('trusted provider admission', () => {
  it('registers commands only after a valid signature is verified', async () => {
    const { generateKeyPairSync, sign } = await import('node:crypto');
    const { createProviderSignatureMessage, registerTrustedProvider } = await import('./index.js');
    const { privateKey, publicKey } = generateKeyPairSync('ed25519');
    const provider = {
      id: 'admitted.vendor', version: '1.0.0',
      commands: [{ manifest: manifest({ id: 'admitted.vendor.echo', name: 'admitted:echo', owner: 'admitted.vendor' }), handler: () => ({ ok: true }) }],
    };
    const signedAt = '2026-12-29T00:00:00.000Z';
    const signature = {
      algorithm: 'ed25519' as const, keyId: 'admission-key', signedAt,
      signature: sign(null, Buffer.from(createProviderSignatureMessage(provider, { algorithm: 'ed25519', keyId: 'admission-key', signedAt })), privateKey).toString('base64'),
    };
    const registry = new CommandRegistry();
    const result = registerTrustedProvider(registry, provider, signature, {
      keys: [{ keyId: 'admission-key', publicKeyPem: publicKey.export({ type: 'spki', format: 'pem' }).toString() }],
      now: () => new Date('2026-12-29T01:00:00.000Z'),
    });
    expect(result.ok).toBe(true);
    expect(registry.resolve('admitted:echo')).toBeDefined();
    if (result.ok) {
      expect(result.keyId).toBe('admission-key');
      expect(result.payloadDigest).toMatch(/^[a-f0-9]{64}$/);
      result.registration.dispose();
    }
    expect(registry.size).toBe(0);
  });

  it('fails closed and leaves the registry unchanged for invalid or revoked signatures', async () => {
    const { generateKeyPairSync, sign } = await import('node:crypto');
    const { createProviderSignatureMessage, registerTrustedProvider } = await import('./index.js');
    const { privateKey, publicKey } = generateKeyPairSync('ed25519');
    const provider = {
      id: 'blocked.vendor', version: '1.0.0',
      commands: [{ manifest: manifest({ id: 'blocked.vendor.echo', name: 'blocked:echo', owner: 'blocked.vendor' }), handler: () => ({ ok: true }) }],
    };
    const signature = {
      algorithm: 'ed25519' as const, keyId: 'blocked-key', signedAt: '2026-12-29T00:00:00.000Z',
      signature: sign(null, Buffer.from(createProviderSignatureMessage(provider, { algorithm: 'ed25519', keyId: 'blocked-key', signedAt: '2026-12-29T00:00:00.000Z' })), privateKey).toString('base64'),
    };
    const registry = new CommandRegistry();
    const base = { now: () => new Date('2026-12-29T01:00:00.000Z') };
    const revoked = registerTrustedProvider(registry, provider, signature, {
      ...base, keys: [{ keyId: 'blocked-key', publicKeyPem: publicKey.export({ type: 'spki', format: 'pem' }).toString(), revoked: true }],
    });
    expect(revoked).toMatchObject({ ok: false, verification: { code: 'REVOKED_KEY' } });
    expect(registry.size).toBe(0);
    const tampered = { ...provider, version: '2.0.0' };
    const invalid = registerTrustedProvider(registry, tampered, signature, {
      ...base, keys: [{ keyId: 'blocked-key', publicKeyPem: publicKey.export({ type: 'spki', format: 'pem' }).toString() }],
    });
    expect(invalid).toMatchObject({ ok: false, verification: { code: 'INVALID_SIGNATURE' } });
    expect(registry.size).toBe(0);
  });

  it('still rejects invalid manifests and command collisions after signature verification', async () => {
    const { generateKeyPairSync, sign } = await import('node:crypto');
    const { createProviderSignatureMessage, registerTrustedProvider } = await import('./index.js');
    const { privateKey, publicKey } = generateKeyPairSync('ed25519');
    const provider = {
      id: 'collision.vendor', version: '1.0.0',
      commands: [{ manifest: manifest({ id: 'collision.vendor.echo', name: 'collision:echo', owner: 'collision.vendor' }), handler: () => ({ ok: true }) }],
    };
    const signature = {
      algorithm: 'ed25519' as const, keyId: 'collision-key', signedAt: '2026-12-29T00:00:00.000Z',
      signature: sign(null, Buffer.from(createProviderSignatureMessage(provider, { algorithm: 'ed25519', keyId: 'collision-key', signedAt: '2026-12-29T00:00:00.000Z' })), privateKey).toString('base64'),
    };
    const registry = new CommandRegistry();
    registry.register(manifest({ id: 'existing.command', name: 'collision:echo' }), () => ({ ok: true }));
    expect(() => registerTrustedProvider(registry, provider, signature, {
      keys: [{ keyId: 'collision-key', publicKeyPem: publicKey.export({ type: 'spki', format: 'pem' }).toString() }],
      now: () => new Date('2026-12-29T01:00:00.000Z'),
    })).toThrowError(CommandRegistryError);
    expect(registry.size).toBe(1);
  });
  it('cryptographically binds signedAt and expiresAt so envelope timestamps cannot be extended', async () => {
    const { generateKeyPairSync, sign } = await import('node:crypto');
    const { createProviderSignatureMessage, verifyProviderSignature } = await import('./index.js');
    const { privateKey, publicKey } = generateKeyPairSync('ed25519');
    const provider = { id: 'vendor.timestamp', version: '1.0.0', commands: [{ manifest: manifest({ id: 'vendor.timestamp.echo', name: 'timestamp:echo', owner: 'vendor.timestamp' }), handler: () => ({ ok: true }) }] };
    const signedAt = '2026-12-29T00:00:00.000Z';
    const expiresAt = '2026-12-29T01:00:00.000Z';
    const signedBytes = createProviderSignatureMessage(provider, { algorithm: 'ed25519', keyId: 'timestamp-key', signedAt, expiresAt });
    const signature = { algorithm: 'ed25519' as const, keyId: 'timestamp-key', signedAt, expiresAt, signature: sign(null, Buffer.from(signedBytes), privateKey).toString('base64') };
    const policy = { keys: [{ keyId: 'timestamp-key', publicKeyPem: publicKey.export({ type: 'spki', format: 'pem' }).toString() }], now: () => new Date('2026-12-29T00:30:00.000Z') };
    expect(verifyProviderSignature(provider, signature, policy).ok).toBe(true);
    expect(verifyProviderSignature(provider, { ...signature, signedAt: '2026-12-29T00:20:00.000Z' }, policy)).toMatchObject({ ok: false, code: 'INVALID_SIGNATURE' });
    expect(verifyProviderSignature(provider, { ...signature, expiresAt: '2026-12-29T23:59:00.000Z' }, policy)).toMatchObject({ ok: false, code: 'INVALID_SIGNATURE' });
  });

});


describe('SQL-backed command audit store', () => {
  const event = {
    commandId: 'demo.publish', commandName: 'demo:publish', actor: 'alice',
    phase: 'succeeded' as const, timestamp: '2026-12-29T01:00:00.000Z',
    risk: 'write' as const, message: 'published',
  };

  it.each(['sqlite', 'postgres'] as const)('creates schema and persists bounded actor-filtered events on %s', async (dialect) => {
    const execute = vi.fn(async (_sql: string, _params?: readonly unknown[]) => 1);
    const query = vi.fn(async (_sql: string, _params?: readonly unknown[]) => [{ event_json: JSON.stringify(event) }]);
    const driver = { dialect, execute, query } as unknown as CommandAuditSqlDriver;
    const store = new SqlCommandAuditStore(driver, { tableName: 'audit_events' });
    await store.ensureSchema();
    expect(execute.mock.calls[0]?.[0]).toContain(dialect === 'postgres' ? 'BIGSERIAL PRIMARY KEY' : 'INTEGER PRIMARY KEY AUTOINCREMENT');
    await store.append(event);
    expect(execute.mock.calls[1]?.[0]).toContain(dialect === 'postgres' ? 'VALUES ($1, $2, $3, $4, $5, $6)' : 'VALUES (?, ?, ?, ?, ?, ?)');
    const results = await store.list({ commandId: 'demo.publish', actor: 'alice', limit: 5 });
    expect(results).toEqual([event]);
    expect(query.mock.calls[0]?.[0]).toContain(dialect === 'postgres' ? 'command_id = $1 AND actor = $2' : 'command_id = ? AND actor = ?');
    expect(query.mock.calls[0]?.[1]).toEqual(['demo.publish', 'alice', 5]);
    results[0]!.message = 'mutated';
    expect(event.message).toBe('published');
  });

  it('rejects unsafe table identifiers and invalid query limits', async () => {
    const execute = vi.fn(async (_sql: string, _params?: readonly unknown[]) => 1);
    const query = vi.fn(async (_sql: string, _params?: readonly unknown[]) => [] as { event_json: string }[]);
    const driver = { dialect: 'sqlite', execute, query } as unknown as CommandAuditSqlDriver;
    expect(() => new SqlCommandAuditStore(driver, { tableName: 'audit; DROP TABLE users' })).toThrow(TypeError);
    const store = new SqlCommandAuditStore(driver);
    await expect(store.list({ limit: 0 })).rejects.toThrow(RangeError);
    expect(query).not.toHaveBeenCalled();
  });

  it('rejects corrupt persisted event rows instead of returning untrusted data', async () => {
    const driver = {
      dialect: 'sqlite', execute: vi.fn(async (_sql: string, _params?: readonly unknown[]) => 1),
      query: vi.fn(async (_sql: string, _params?: readonly unknown[]) => [{ event_json: '{broken' }]),
    } as unknown as CommandAuditSqlDriver;
    const store = new SqlCommandAuditStore(driver);
    await expect(store.list()).rejects.toThrow();
  });

  it('validates event shape before persistence and after deserialization', async () => {
    const execute = vi.fn(async (_sql: string, _params?: readonly unknown[]) => 1);
    const malformedQuery = vi.fn(async (_sql: string, _params?: readonly unknown[]) => [{ event_json: JSON.stringify({ commandId: 'x' }) }]);
    const driver = { dialect: 'sqlite', execute, query: malformedQuery } as unknown as CommandAuditSqlDriver;
    const store = new SqlCommandAuditStore(driver);
    await expect(store.append({ commandId: '' } as never)).rejects.toThrow(TypeError);
    expect(execute).not.toHaveBeenCalled();
    await expect(store.list()).rejects.toThrow(TypeError);
  });
});


describe('manifest runtime hardening', () => {
  const invalidFieldCases: Array<[string, Partial<CommandManifest>]> = [
    ['id missing', { id: '' }], ['id whitespace', { id: '   ' }], ['id too long', { id: 'a'.repeat(201) }],
    ['name missing', { name: '' }], ['name whitespace', { name: '  ' }], ['name too long', { name: 'a'.repeat(161) }],
    ['version missing', { version: '' }], ['version malformed', { version: 'v1' }],
    ['description missing', { description: '' }], ['description too long', { description: 'x'.repeat(4001) }],
    ['domain missing', { domain: '' }], ['domain too long', { domain: 'x'.repeat(121) }],
    ['owner missing', { owner: '' }], ['owner too long', { owner: 'x'.repeat(201) }],
    ['unknown risk', { risk: 'danger' as never }], ['unknown mode', { mode: 'shell' as never }],
    ['invalid timeout type', { timeoutMs: '100' as never }], ['zero timeout', { timeoutMs: 0 }],
    ['fraction timeout', { timeoutMs: 1.5 }], ['too large timeout', { timeoutMs: 86_400_001 }],
    ['approval non boolean', { approvalRequired: 'yes' as never }], ['idempotent non boolean', { idempotent: 1 as never }],
    ['aliases not array', { aliases: 'test:alias' as never }], ['scopes not array', { scopes: 'scope' as never }],
    ['capabilities not array', { capabilities: {} as never }], ['platforms not array', { platforms: 4 as never }],
    ['tags not array', { tags: true as never }], ['blank alias', { aliases: [''] }],
    ['blank scope', { scopes: [' '] }], ['blank capability', { capabilities: [''] }],
    ['blank platform', { platforms: [' '] }], ['blank tag', { tags: [''] }],
    ['long alias', { aliases: ['x'.repeat(201)] }], ['long scope', { scopes: ['x'.repeat(201)] }],
    ['long capability', { capabilities: ['x'.repeat(201)] }], ['long platform', { platforms: ['x'.repeat(201)] }],
    ['long tag', { tags: ['x'.repeat(201)] }], ['duplicate scope', { scopes: ['read', 'read'] }],
    ['duplicate capability', { capabilities: ['fs.read', 'fs.read'] }], ['duplicate platform', { platforms: ['node', 'node'] }],
    ['duplicate tag', { tags: ['safe', 'safe'] }], ['duplicate alias', { aliases: ['test:one', 'test:one'] }],
    ['invalid alias syntax', { aliases: ['Bad Alias'] }], ['alias equals name', { aliases: ['test:echo'] }],
    ['write requires idempotency declaration', { risk: 'write' }], ['destructive requires approval', { risk: 'destructive', idempotent: false }],
    ['financial requires approval', { risk: 'financial', idempotent: false }], ['sensitive requires approval', { risk: 'sensitive', idempotent: false }],
    ['physical requires approval', { risk: 'physical', idempotent: false }],
  ];

  it.each(invalidFieldCases)('rejects malformed manifest field: %s', (_label, overrides) => {
    expect(validateManifest(manifest(overrides)).length).toBeGreaterThan(0);
  });


  it('accepts valid semantic versions including beta prereleases', () => {
    expect(validateManifest(manifest({ version: '0.2.0-beta.3' }))).toEqual([]);
    expect(validateManifest(manifest({ version: '1.2.3' }))).toEqual([]);
  });

  it('rejects non-object manifest values without throwing', () => {
    expect(validateManifest(null as never)).not.toEqual([]);
    expect(validateManifest([] as never)).not.toEqual([]);
    expect(validateManifest('invalid' as never)).not.toEqual([]);
  });

  it('rejects malformed schema enum values and schema keyword types', () => {
    expect(validateManifest(manifest({ input: { type: 'object', enum: [Number.NaN] } })).length).toBeGreaterThan(0);
    expect(validateManifest(manifest({ input: { type: 'object', uniqueItems: 'yes' as never } })).length).toBeGreaterThan(0);
  });
});


describe('provider registration boundary validation', () => {
  it('rejects malformed provider containers and entries without mutating registry', () => {
    const registry = new CommandRegistry();
    for (const provider of [null, [], {}, { id: '', version: '1.0.0', commands: [] },
      { id: 'x'.repeat(201), version: '1.0.0', commands: [] },
      { id: 'provider', version: '1.0', commands: [{ manifest: manifest(), handler: () => ({ ok: true }) }] },
      { id: 'provider', version: '1.0.0', commands: [null] },
      { id: 'provider', version: '1.0.0', commands: [{ manifest: manifest() }] }]) {
      expect(() => registerProvider(registry, provider as never)).toThrow();
      expect(registry.size).toBe(0);
    }
  });

  it('rejects invalid registry instances', () => {
    expect(() => registerProvider({} as never, {
      id: 'provider', version: '1.0.0',
      commands: [{ manifest: manifest({ owner: 'provider' }), handler: () => ({ ok: true }) }],
    })).toThrow();
  });

  it('validates enum finite numbers, uniqueItems and schema descriptions', () => {
    expect(validateManifest(manifest({ input: { type: 'object', enum: [Number.POSITIVE_INFINITY] } })).length).toBeGreaterThan(0);
    expect(validateManifest(manifest({ input: { type: 'object', uniqueItems: 'true' as never } })).length).toBeGreaterThan(0);
    expect(validateManifest(manifest({ input: { type: 'object', description: 'x'.repeat(2001) } })).length).toBeGreaterThan(0);
  });
});


describe('command API and resolver hardening', () => {
  it('rejects malformed request shapes, methods, actors and body types', async () => {
    const registry = new CommandRegistry();
    const executor = new CommandExecutor(registry);
    for (const request of [null, {}, { method: 'DELETE', path: '/commands' },
      { method: 'GET', path: 4 }, { method: 'GET', path: '/commands', actor: ' ' },
      { method: 'POST', path: '/commands/test:echo/execute', body: 42 }]) {
      const response = await handleCommandApiRequest(registry, executor, request as never);
      expect(response.status).toBeGreaterThanOrEqual(400);
    }
  });

  it('rejects invalid API body limits instead of silently disabling the guard', async () => {
    const registry = new CommandRegistry();
    const executor = new CommandExecutor(registry);
    for (const maxBodyBytes of [0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY, 10 * 1024 * 1024 + 1]) {
      const response = await handleCommandApiRequest(registry, executor,
        { method: 'POST', path: '/commands/test:echo/execute', body: '{}' }, { maxBodyBytes });
      expect(response.status).toBe(500);
    }
  });

  it('enforces byte limit on multibyte JSON body', async () => {
    const registry = new CommandRegistry();
    const executor = new CommandExecutor(registry);
    const response = await handleCommandApiRequest(registry, executor,
      { method: 'POST', path: '/commands/test:echo/execute', body: JSON.stringify({ message: 'ééé' }) },
      { maxBodyBytes: 10 });
    expect(response.status).toBe(413);
  });

  it('returns safe resolver errors and rejects invalid confidence thresholds', async () => {
    const registry = new CommandRegistry();
    const executor = new CommandExecutor(registry);
    const resolver = { resolve: async () => null };
    expect((await planCommandIntent(registry, executor, resolver, 'do it', { minimumConfidence: 1.1 })).code).toBe('INVALID_CONFIDENCE_THRESHOLD');
    expect((await planCommandIntent(registry, executor, { resolve: async () => { throw new Error('offline'); } }, 'do it')).code).toBe('INTENT_RESOLVER_ERROR');
    expect((await planCommandIntent(registry, executor, { resolve: async () => ({ commandName: '', input: {}, confidence: 0.9 }) }, 'do it')).code).toBe('INVALID_RESOLUTION');
  });

  it('rejects malformed remote transports and command ids', () => {
    expect(() => createRemoteCommandHandler('', { invoke: async () => ({ ok: true }) })).toThrow();
    expect(() => createRemoteCommandHandler('cmd', {} as never)).toThrow();
  });

  it('rejects incomplete device interlocks and actuators', () => {
    expect(() => createInterlockedDeviceHandler({ verifySafeState: async () => true } as never, async () => ({ ok: true }))).toThrow();
    expect(() => createInterlockedDeviceHandler({ verifySafeState: async () => true, emergencyStop: async () => {} }, null as never)).toThrow();
  });
});


describe('managed execution admission hardening', () => {
  it('rejects unknown commands and invalid input before allocating execution records', () => {
    const registry = new CommandRegistry();
    registry.register(manifest(), () => ({ ok: true }));
    const manager = new CommandExecutionManager(new CommandExecutor(registry));
    expect(() => manager.start('missing:command', { message: 'x' })).toThrow();
    expect(() => manager.start('test:echo', {})).toThrow();
    expect(manager.list()).toHaveLength(0);
  });

  it('uses collision-resistant ids across independent manager instances', () => {
    const registry = new CommandRegistry();
    registry.register(manifest(), () => ({ ok: true }));
    const executor = new CommandExecutor(registry);
    const firstManager = new CommandExecutionManager(executor);
    const secondManager = new CommandExecutionManager(executor);
    const first = firstManager.start('test:echo', { message: 'one' }, { policy: { authorize: () => true } });
    const second = secondManager.start('test:echo', { message: 'two' }, { policy: { authorize: () => true } });
    expect(first.id).not.toBe(second.id);
  });

  it('rejects unknown status and malformed actor filters', () => {
    const registry = new CommandRegistry();
    const manager = new CommandExecutionManager(new CommandExecutor(registry));
    expect(() => manager.list({ status: 'queued' as never })).toThrow();
    expect(() => manager.list({ actor: ' ' })).toThrow();
    expect(() => manager.list({ actor: 'x'.repeat(201) })).toThrow();
  });
});


describe('managed execution boundary validation', () => {
  it('rejects invalid executor and manager options', () => {
    const registry = new CommandRegistry();
    const executor = new CommandExecutor(registry);
    expect(() => new CommandExecutionManager(null as never)).toThrowError(CommandRegistryError);
    expect(() => new CommandExecutionManager(executor, null as never)).toThrowError(CommandRegistryError);
    expect(() => new CommandExecutionManager(executor, { maxRecords: 0 })).toThrowError(CommandRegistryError);
    expect(() => new CommandExecutionManager(executor, { maxActive: 0 })).toThrowError(CommandRegistryError);
    expect(() => new CommandExecutionManager(executor, { maxActive: 2, maxActivePerActor: 3 })).toThrowError(CommandRegistryError);
  });

  it('rejects malformed start arguments before allocating a record', () => {
    const registry = new CommandRegistry();
    registry.register(manifest(), () => ({ ok: true }));
    const manager = new CommandExecutionManager(new CommandExecutor(registry));
    expect(() => manager.start(' ', { message: 'x' })).toThrowError(CommandRegistryError);
    expect(() => manager.start('test:echo', null as never)).toThrowError(CommandRegistryError);
    expect(() => manager.start('test:echo', { message: 'x' }, { actor: ' ' })).toThrowError(CommandRegistryError);
    expect(() => manager.start('test:echo', { message: 'x' }, null as never)).toThrowError(CommandRegistryError);
    expect(manager.list()).toHaveLength(0);
  });

  it('returns undefined for malformed lookup identities and rejects malformed wait actor', async () => {
    const manager = new CommandExecutionManager(new CommandExecutor(new CommandRegistry()));
    expect(manager.get(null as never)).toBeUndefined();
    expect(manager.get('missing', ' ')).toBeUndefined();
    expect(await manager.waitFor(null as never)).toBeUndefined();
    await expect(manager.waitFor('missing', { actor: ' ' })).rejects.toThrowError(CommandRegistryError);
  });

  it('rejects malformed cancellation reason and actor without aborting work', async () => {
    const registry = new CommandRegistry();
    let started!: () => void;
    const entered = new Promise<void>((resolve) => { started = resolve; });
    registry.register(manifest(), (_input, context) => new Promise((resolve) => {
      entered();
      context.signal.addEventListener('abort', () => resolve({ ok: false, code: 'CANCELLED' }), { once: true });
    }));
    const manager = new CommandExecutionManager(new CommandExecutor(registry));
    const execution = manager.start('test:echo', { message: 'safe' }, { actor: 'alice', policy: { authorize: () => true } });
    await entered;
    expect(manager.cancel(execution.id, ' ', 'alice')).toBe(false);
    expect(manager.cancel(execution.id, 'wrong actor', ' ')).toBe(false);
    expect(manager.cancel(execution.id, 'x'.repeat(2_001), 'alice')).toBe(false);
    expect(manager.cancel(execution.id, 'valid cancellation', 'alice')).toBe(true);
  });

  it('validates manager active limits against actor limits', () => {
    const manager = new CommandExecutionManager(new CommandExecutor(new CommandRegistry()), { maxRecords: 5, maxActive: 2, maxActivePerActor: 2 });
    expect(manager.list()).toEqual([]);
  });
});


describe('command API dependency and path validation', () => {
  it('rejects invalid registry and executor dependencies with server errors', async () => {
    const registry = new CommandRegistry();
    const executor = new CommandExecutor(registry);
    const request = { method: 'GET', path: '/commands' } as const;
    expect((await handleCommandApiRequest(null as never, executor, request)).status).toBe(500);
    expect((await handleCommandApiRequest(registry, null as never, request)).status).toBe(500);
  });

  it('rejects malformed options and non-manager execution manager values', async () => {
    const registry = new CommandRegistry();
    const executor = new CommandExecutor(registry);
    const request = { method: 'GET', path: '/commands' } as const;
    expect((await handleCommandApiRequest(registry, executor, request, null as never)).status).toBe(500);
    expect((await handleCommandApiRequest(registry, executor, request, { executionManager: {} as never })).status).toBe(500);
  });

  it.each(['/commands/test:echo?debug=1', '/commands/test:echo#fragment', '/commands/test:echo\u0000', '/commands/test:echo\n'])(
    'rejects non-canonical request path %s', async (path) => {
      const registry = new CommandRegistry();
      const response = await handleCommandApiRequest(registry, new CommandExecutor(registry), { method: 'GET', path });
      expect(response.status).toBe(400);
    },
  );

  it('accepts a canonical route path and returns command manifest', async () => {
    const registry = new CommandRegistry();
    registry.register(manifest(), () => ({ ok: true }));
    const response = await handleCommandApiRequest(registry, new CommandExecutor(registry), { method: 'GET', path: '/commands/test%3Aecho' });
    expect(response.status).toBe(200);
  });
});


describe('managed execution bulk cancellation validation', () => {
  it('rejects invalid bulk cancellation reason and actor filters', () => {
    const manager = new CommandExecutionManager(new CommandExecutor(new CommandRegistry()));
    expect(() => manager.cancelAll(' ')).toThrowError(CommandRegistryError);
    expect(() => manager.cancelAll('x'.repeat(2_001))).toThrowError(CommandRegistryError);
    expect(() => manager.cancelAll('shutdown', ' ')).toThrowError(CommandRegistryError);
    expect(() => manager.cancelAll('shutdown', null as never)).toThrowError(CommandRegistryError);
    expect(manager.cancelAll('shutdown', 'alice')).toBe(0);
  });

  it('cancels only matching actor when actor filter is supplied', async () => {
    const registry = new CommandRegistry();
    registry.register(manifest(), (_input, context) => new Promise((resolve) =>
      context.signal.addEventListener('abort', () => resolve({ ok: false, code: 'CANCELLED' }), { once: true }),
    ));
    const manager = new CommandExecutionManager(new CommandExecutor(registry));
    const alice = manager.start('test:echo', { message: 'alice' }, { actor: 'alice', policy: { authorize: () => true } });
    const bob = manager.start('test:echo', { message: 'bob' }, { actor: 'bob', policy: { authorize: () => true } });
    expect(manager.cancelAll('alice shutdown', 'alice')).toBe(1);
    expect(manager.get(alice.id)?.status).toBe('running');
    expect(manager.cancelAll('global shutdown')).toBe(1);
    await vi.waitFor(() => expect(manager.get(alice.id)?.status).toBe('cancelled'));
    await vi.waitFor(() => expect(manager.get(bob.id)?.status).toBe('cancelled'));
  });
});
