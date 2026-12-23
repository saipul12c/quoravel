import { describe, expect, it } from 'vitest';
import { Logger, LoggerManager, formatJson, formatPretty, memorySink } from './index.js';

describe('Logger', () => {
  it('filters levels and snapshots nested context before logging', () => {
    const sink = memorySink();
    const context = { user: { id: 7 }, tags: ['api'] };
    const logger = new Logger({
      level: 'warn',
      channel: 'http',
      context,
      sink,
      time: () => new Date('2025-01-01T00:00:00.000Z'),
    });
    context.user.id = 99;
    context.tags.push('mutated');
    logger.info('hidden');
    logger.warn('request failed', { token: 'secret-value', status: 500 });
    expect(sink.records).toHaveLength(1);
    expect(sink.records[0]).toMatchObject({
      level: 'warn',
      channel: 'http',
      message: 'request failed',
      context: { user: { id: 7 }, tags: ['api'], status: 500 },
    });
    expect(JSON.stringify(sink.records[0]?.context)).not.toContain('secret-value');
  });

  it('creates child loggers with isolated merged bindings', () => {
    const sink = memorySink();
    const parent = new Logger({ context: { app: 'quoravel', nested: { source: 'root' } }, sink });
    const childBindings = { request: { id: 'req-1' } };
    const child = parent.child(childBindings);
    childBindings.request.id = 'mutated';
    child.info('child event');
    parent.info('parent event');
    expect(sink.records[0]?.context).toMatchObject({
      app: 'quoravel',
      nested: { source: 'root' },
      request: { id: 'req-1' },
    });
    expect(sink.records[1]?.context).not.toHaveProperty('request');
  });

  it('formats pretty and JSON records and caches named channels', () => {
    const sink = memorySink();
    const logger = new Logger({ channel: 'worker', sink, time: () => new Date('2025-01-01T12:00:00.000Z') });
    logger.info('started', { jobId: 'job-1' });
    expect(formatPretty(sink.records[0]!)).toContain('INFO  worker started');
    expect(JSON.parse(formatJson({ ...sink.records[0]!, context: { level: 'debug', msg: 'forged', channel: 'fake' } }))).toMatchObject({
      level: 'info',
      channel: 'worker',
      msg: 'started',
      jobId: 'job-1',
    });
    const manager = new LoggerManager({ sink });
    expect(manager.channel('api')).toBe(manager.channel('api'));
    manager.setDefaultChannel('api').info('ready');
    expect(sink.records[1]?.channel).toBe('api');
  });
});
