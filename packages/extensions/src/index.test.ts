import { describe, expect, it } from 'vitest';
import { ExtensionManager, ExtensionRuntime } from './index.js';

describe('ExtensionManager', () => {
  it('enforces dependency activation and reverse dependency safety', () => {
    const manager = new ExtensionManager();
    manager.install({ name: 'base' });
    manager.install({ name: 'feature', dependsOn: ['base'] });
    expect(() => manager.enable('feature')).toThrow('belum diaktifkan');
    manager.enable('base');
    manager.enable('feature');
    expect(manager.isEnabled('feature')).toBe(true);
    expect(() => manager.disable('base')).toThrow('bergantung');
    expect(() => manager.uninstall('base')).toThrow('bergantung');
    manager.disable('feature');
    expect(manager.uninstall('feature')).toBe(true);
  });

  it('defensively copies extension manifests on input and output', () => {
    const manager = new ExtensionManager();
    const capabilities = ['memory.store'];
    const installed = manager.install({ name: 'memory', capabilities });

    capabilities.push('external.mutation');
    (installed.manifest.capabilities as string[]).push('returned.mutation');
    const listed = manager.list()[0];
    if (!listed) throw new Error('Expected installed extension');
    (listed.manifest.capabilities as string[]).push('listed.mutation');

    expect(manager.findByCapability('memory.store')).toHaveLength(1);
    expect(manager.findByCapability('external.mutation')).toHaveLength(0);
    expect(manager.findByCapability('returned.mutation')).toHaveLength(0);
    expect(manager.findByCapability('listed.mutation')).toHaveLength(0);
    expect(manager.get('memory')?.manifest.capabilities).toEqual(['memory.store']);
  });

  it('rejects duplicate installs and exposes list state', () => {
    const manager = new ExtensionManager();
    manager.install({ name: 'one' });
    expect(() => manager.install({ name: 'one' })).toThrow('sudah terpasang');
    expect(manager.list('disabled')).toHaveLength(1);
    expect(manager.has('one')).toBe(true);
  });

  it('discovers capabilities and ignores absent optional dependencies', () => {
    const manager = new ExtensionManager();
    manager.install({ name: 'memory', capabilities: ['memory.store'] });
    manager.install({ name: 'assistant', optionalDependencies: ['memory'], capabilities: ['agent.memory'] });
    manager.enable('assistant');
    expect(manager.findByCapability('memory.store')).toHaveLength(1);
    expect(manager.resolveEnabled().map((item) => item.manifest.name)).toEqual(['assistant']);
  });

  it('rejects conflicts and circular dependencies', () => {
    const manager = new ExtensionManager();
    manager.install({ name: 'safe', conflictsWith: ['unsafe'] });
    manager.install({ name: 'unsafe' });
    manager.enable('unsafe');
    expect(() => manager.enable('safe')).toThrow('bertentangan');

    const cyclic = new ExtensionManager();
    cyclic.install({ name: 'a', dependsOn: ['b'] });
    cyclic.install({ name: 'b', dependsOn: ['a'] });
    expect(() => cyclic.enable('b')).toThrow('melingkar');
  });
});

describe('ExtensionRuntime', () => {
  it('starts dependencies first and stops in reverse order', async () => {
    const manager = new ExtensionManager();
    manager.install({ name: 'storage' });
    manager.install({ name: 'memory', dependsOn: ['storage'] });
    manager.enable('storage');
    manager.enable('memory');

    const calls: string[] = [];
    const runtime = new ExtensionRuntime(manager)
      .registerLifecycle('storage', { setup: () => { calls.push('start-storage'); return () => { calls.push('stop-storage'); }; } })
      .registerLifecycle('memory', { setup: () => { calls.push('start-memory'); return () => { calls.push('stop-memory'); }; } });

    expect(await runtime.startAll()).toBe(2);
    expect(calls).toEqual(['start-storage', 'start-memory']);
    expect(await runtime.stopAll()).toBe(2);
    expect(calls).toEqual(['start-storage', 'start-memory', 'stop-memory', 'stop-storage']);
    expect(manager.isEnabled('storage')).toBe(false);
  });

  it('rolls back enabled state when setup fails', async () => {
    const manager = new ExtensionManager();
    manager.install({ name: 'broken' });
    const runtime = new ExtensionRuntime(manager).registerLifecycle('broken', {
      setup: async () => { throw new Error('setup failed'); },
    });
    await expect(runtime.start('broken')).rejects.toThrow('setup failed');
    expect(manager.isEnabled('broken')).toBe(false);
    expect(runtime.status()[0]?.state).toBe('stopped');
  });

  it('keeps a running extension registered when cleanup fails', async () => {
    const manager = new ExtensionManager();
    manager.install({ name: 'resource' });
    const runtime = new ExtensionRuntime(manager).registerLifecycle('resource', {
      setup: () => () => { throw new Error('cleanup failed'); },
    });
    await runtime.start('resource');
    await expect(runtime.stop('resource')).rejects.toThrow('cleanup failed');
    expect(runtime.status()[0]?.state).toBe('running');
  });

  it('does not allow uninstall while running', async () => {
    const manager = new ExtensionManager();
    manager.install({ name: 'one' });
    const runtime = new ExtensionRuntime(manager);
    await runtime.start('one');
    expect(() => runtime.uninstall('one')).toThrow('masih berjalan');
  });
});
