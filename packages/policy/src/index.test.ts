import { describe, expect, it } from 'vitest';
import { PolicyEngine } from './index.js';

describe('PolicyEngine', () => {
  it('uses priority, wildcard matching, and default deny', () => {
    const engine = new PolicyEngine()
      .add({ id: 'allow-read', effect: 'allow', actions: ['posts.*'], resources: ['posts.*'], priority: 1 })
      .add({ id: 'deny-secret', effect: 'deny', actions: ['posts.read'], resources: ['posts.secret'], priority: 10 });
    const subject = { id: 'user-1', roles: ['reader'] };
    expect(engine.evaluate({ action: 'posts.read', resource: 'posts.secret', subject }).ruleId).toBe('deny-secret');
    expect(engine.can({ action: 'posts.update', resource: 'posts.123', subject })).toBe(true);
    expect(engine.evaluate({ action: 'users.delete', resource: 'users.1', subject }).effect).toBe('abstain');
  });

  it('snapshots rule definitions and rulesFor results', () => {
    const actions = ['reports.read'];
    const resources = ['reports.*'];
    const engine = new PolicyEngine();
    engine.add({ id: 'read-reports', effect: 'allow', actions, resources });
    actions[0] = 'users.delete';
    resources[0] = 'users.*';
    const exposed = engine.rulesFor('reports.read');
    (exposed[0]!.actions as string[])[0] = 'users.delete';
    expect(engine.can({
      action: 'reports.read',
      resource: 'reports.monthly',
      subject: { id: 'user-1' },
    })).toBe(true);
    expect(engine.can({
      action: 'users.delete',
      resource: 'users:1',
      subject: { id: 'user-1' },
    })).toBe(false);
  });

  it('rejects duplicate and invalid rule definitions', () => {
    const engine = new PolicyEngine();
    expect(() => engine.add({ id: '', effect: 'allow', actions: ['*'], resources: ['*'] })).toThrow();
    expect(() => engine.add({ id: 'empty', effect: 'allow', actions: [], resources: ['*'] })).toThrow();
    expect(() => engine.add({ id: 'nan', effect: 'allow', actions: ['*'], resources: ['*'], priority: Number.NaN })).toThrow();
    engine.add({ id: 'unique', effect: 'allow', actions: ['*'], resources: ['*'] });
    expect(() => engine.add({ id: 'unique', effect: 'deny', actions: ['*'], resources: ['*'] })).toThrow();
  });
});
