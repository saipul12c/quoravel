import { describe, expect, it } from 'vitest';
import { AlertManager } from './index.js';

describe('AlertManager', () => {
  it('deduplicates alerts and advances lifecycle states', () => {
    let now = 100;
    const manager = new AlertManager({ now: () => now });
    const first = manager.raise({ title: 'Database unavailable', key: 'db', severity: 'critical' });
    now += 10;
    const duplicate = manager.raise({ title: 'Database unavailable', key: 'db' });
    expect(duplicate.id).toBe(first.id);
    expect(duplicate.occurrences).toBe(2);
    expect(manager.acknowledge('db')).toBe(true);
    expect(manager.list()[0]?.status).toBe('acknowledged');
    now += 10;
    expect(manager.resolve('db')).toBe(true);
    expect(manager.active()).toHaveLength(0);
    expect(manager.resolve('db')).toBe(false);
  });

  it('isolates nested metadata on input, reads, and listener snapshots', () => {
    const manager = new AlertManager();
    const input = { nested: { tags: ['database'] } };
    let emitted: { metadata: Record<string, unknown> } | undefined;
    manager.subscribe((alert) => { emitted = alert; });
    const alert = manager.raise({ title: 'Alert', metadata: input });
    input.nested.tags.push('mutated-input');
    (alert.metadata.nested as { tags: string[] }).tags.push('mutated-result');
    (emitted!.metadata.nested as { tags: string[] }).tags.push('mutated-listener');
    expect((manager.list()[0]!.metadata.nested as { tags: string[] }).tags).toEqual(['database']);
  });

  it('supports listener unsubscribe and clear', () => {
    const manager = new AlertManager();
    let calls = 0;
    const unsubscribe = manager.subscribe(() => { calls += 1; });
    manager.raise({ title: 'one' });
    unsubscribe();
    manager.raise({ title: 'two' });
    expect(calls).toBe(1);
    manager.clear();
    expect(manager.list()).toEqual([]);
  });
});
