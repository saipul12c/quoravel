import { describe, expect, it } from 'vitest';
import { HealthRegistry, aggregateStatus } from './index.js';

describe('HealthRegistry', () => {
  it('aggregates healthy, degraded, and unhealthy outcomes', async () => {
    let now = 100;
    const registry = new HealthRegistry({ now: () => ++now });
    registry.register('database', () => true);
    registry.register('cache', () => ({ status: 'degraded', message: 'slow' }));
    registry.register('queue', async () => { throw new Error('offline'); });
    const report = await registry.run();
    expect(report.status).toBe('unhealthy');
    expect(report.checks.map((check) => check.status)).toEqual(['healthy', 'degraded', 'unhealthy']);
    expect(report.checks[2]?.message).toBe('offline');
    expect(report.durationMs).toBeGreaterThan(0);
    expect(aggregateStatus(report.checks)).toBe('unhealthy');
  });

  it('supports registration, unregistration, and an empty healthy report', async () => {
    const registry = new HealthRegistry();
    const unregister = registry.register('ready', () => 'healthy');
    expect(registry.has('ready')).toBe(true);
    unregister();
    expect(registry.unregister('missing')).toBe(false);
    await expect(registry.run()).resolves.toMatchObject({ status: 'healthy', checks: [] });
  });
});
