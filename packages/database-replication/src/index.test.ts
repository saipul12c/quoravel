import { describe, expect, it } from 'vitest';
import { ReplicationManager } from './index.js';

describe('ReplicationManager', () => {
  it('routes writes to primary and reads round-robin across healthy replicas', () => {
    const manager = new ReplicationManager({
      primary: { name: 'primary', connection: 'P' },
      replicas: [{ name: 'r1', connection: 'A' }, { name: 'r2', connection: 'B' }],
    });
    expect(manager.write()).toBe('P');
    expect(manager.read()).toBe('A');
    expect(manager.read()).toBe('B');
    manager.markUnhealthy('r1');
    expect(manager.read()).toBe('B');
    manager.markHealthy('r1');
    expect(manager.stats()).toMatchObject({ reads: 3, writes: 1 });
  });
  it('selects least lag and falls back to primary', () => {
    const manager = new ReplicationManager({
      primary: { name: 'p', connection: 'P' },
      replicas: [{ name: 'slow', connection: 'S', lagMs: 20 }, { name: 'fast', connection: 'F', lagMs: 2 }],
      strategy: 'least-lag',
    });
    expect(manager.read()).toBe('F');
    manager.markUnhealthy('fast');
    manager.markUnhealthy('slow');
    expect(manager.read()).toBe('P');
    expect(() => manager.addReplica({ name: 'slow', connection: 'S' })).toThrow();
  });
});
