import { describe, expect, it } from 'vitest';
import { createAuditLogger, redactMetadata } from './index.js';

describe('audit log redaction and immutability', () => {
  it('redacts sensitive keys nested inside arrays and nested objects', () => {
    expect(redactMetadata({
      events: [{ accessToken: 'secret-token', nested: [{ password: 'secret-password' }] }],
    })).toEqual({
      events: [{ accessToken: '[REDACTED]', nested: [{ password: '[REDACTED]' }] }],
    });
  });

  it('does not expose stored entries through record or query results', async () => {
    const logger = createAuditLogger();
    const returned = await logger.record({
      action: 'user.login',
      actor: { id: 'user-1' },
      metadata: { context: { label: 'original' } },
    });
    (returned.metadata.context as { label: string }).label = 'mutated-return';
    returned.actor.id = 'mutated-actor';

    const queried = logger.query()[0]!;
    expect((queried.metadata.context as { label: string }).label).toBe('original');
    expect(queried.actor.id).toBe('user-1');

    (queried.metadata.context as { label: string }).label = 'mutated-query';
    expect((logger.query()[0]!.metadata.context as { label: string }).label).toBe('original');
  });

  it('isolates sink snapshots from the internal audit record', async () => {
    const logger = createAuditLogger([{
      append(entry) {
        entry.actor.id = 'sink-mutated';
        (entry.metadata.context as { label: string }).label = 'sink-mutated';
      },
    }]);
    await logger.record({ action: 'test', actor: { id: 'safe' }, metadata: { context: { label: 'safe' } } });
    const entry = logger.query()[0]!;
    expect(entry.actor.id).toBe('safe');
    expect((entry.metadata.context as { label: string }).label).toBe('safe');
  });
});
