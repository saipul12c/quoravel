import { describe, expect, it, vi } from 'vitest';
import { ContextBag, Workflow, createWorkflow, type WorkflowCheckpoint, type WorkflowCheckpointAdapter, type WorkflowContext } from './index.js';

describe('Workflow', () => {
  it('runs steps in order with shared context and skip predicates', async () => {
    const workflow = createWorkflow([
      { id: 'one', run: (ctx) => { ctx.set('value', 2); } },
      { id: 'skip', when: (ctx) => ctx.get<number>('value') === 2, run: () => { throw new Error('not run'); } },
      { id: 'two', run: (ctx) => { ctx.set('value', ctx.require<number>('value') * 3); } },
    ]);
    const result = await workflow.run({ source: 'test' });
    expect(result.ok).toBe(true);
    expect(result.context.get('value')).toBe(6);
    expect(result.steps.map((step) => step.status)).toEqual(['completed', 'skipped', 'completed']);
  });

  it('supports continue-on-error and stops by default', async () => {
    const workflow = new Workflow().addStep({ id: 'bad', run: () => { throw new Error('oops'); }, onError: 'continue' })
      .addStep({ id: 'next', run: (ctx) => { ctx.set('ran', true); } });
    const result = await workflow.run();
    expect(result.ok).toBe(false);
    expect(result.steps[0]?.error).toBe('oops');
    expect(result.context.get('ran')).toBe(true);
    expect(() => workflow.addStep({ id: 'bad', run: () => {} })).toThrow('sudah ada');
    const stopped = await new Workflow().addStep({ id: 'stop', run: () => { throw new Error('stop'); } }).run();
    expect(stopped.steps).toHaveLength(1);
  });

  it('requires existing context keys', () => {
    const context = new ContextBag();
    expect(() => context.require('missing')).toThrow();
  });

  it('orders dependency steps and skips dependents after a failed dependency', async () => {
    const order: string[] = [];
    const workflow = createWorkflow([
      { id: 'last', dependsOn: ['first'], run: () => { order.push('last'); } },
      { id: 'first', run: () => { order.push('first'); } },
    ]);
    const result = await workflow.run();
    expect(order).toEqual(['first', 'last']);
    expect(result.ok).toBe(true);

    const failed = await createWorkflow([
      { id: 'root', run: () => { throw new Error('failed'); }, onError: 'continue' },
      { id: 'child', dependsOn: ['root'], run: () => { throw new Error('must not run'); } },
    ]).run();
    expect(failed.steps[1]?.status).toBe('skipped');
    expect(failed.steps[1]?.skippedReason).toContain('root');
  });

  it('rejects missing dependencies and cycles', async () => {
    await expect(createWorkflow([{ id: 'a', dependsOn: ['missing'], run: () => {} }]).run()).rejects.toThrow('tidak ditemukan');
    await expect(createWorkflow([
      { id: 'a', dependsOn: ['b'], run: () => {} },
      { id: 'b', dependsOn: ['a'], run: () => {} },
    ]).run()).rejects.toThrow('cycle');
  });

  it('retries a failed step and reports attempts', async () => {
    let count = 0;
    const result = await createWorkflow([{ id: 'retry', retry: 2, run: () => {
      count += 1;
      if (count < 3) throw new Error('again');
    } }]).run();
    expect(result.ok).toBe(true);
    expect(count).toBe(3);
    expect(result.steps[0]?.attempts).toBe(3);
  });

  it('enforces step timeout and exposes an abort signal', async () => {
    let observedSignal: AbortSignal | undefined;
    const handler = vi.fn((context: WorkflowContext) => new Promise<void>((resolve) => {
      observedSignal = context.signal;
      context.signal.addEventListener('abort', () => resolve(), { once: true });
    }));
    const result = await createWorkflow([{ id: 'slow', timeoutMs: 5, run: handler }]).run();
    expect(result.ok).toBe(false);
    expect(result.steps[0]?.status).toBe('failed');
    expect(result.steps[0]?.error).toContain('timeout');
    expect(observedSignal?.aborted).toBe(true);
  });

  it('cancels the workflow using the caller signal', async () => {
    const controller = new AbortController();
    const workflow = createWorkflow([{ id: 'wait', run: (context) => new Promise<void>((resolve) => {
      context.signal.addEventListener('abort', () => resolve(), { once: true });
      controller.abort();
    }) }, { id: 'never', run: () => { throw new Error('not run'); } }]);
    const result = await workflow.run(null, { signal: controller.signal });
    expect(result.cancelled).toBe(true);
    expect(result.steps[0]?.status).toBe('cancelled');
    expect(result.steps).toHaveLength(1);
  });

  it('persists checkpoints and resumes without rerunning completed steps', async () => {
    let saved: WorkflowCheckpoint | null = null;
    const adapter: WorkflowCheckpointAdapter = {
      load: async () => saved,
      save: async (checkpoint) => { saved = checkpoint; },
    };
    let firstRuns = 0;
    const workflow = createWorkflow([
      { id: 'first', run: (context) => { firstRuns += 1; context.set('value', 10); } },
      { id: 'second', run: (context) => { context.set('value', context.require<number>('value') + 5); } },
    ]);
    const initial = await workflow.run(null, { runId: 'resume-test', checkpoint: adapter });
    expect(initial.ok).toBe(true);
    const checkpoint = saved as WorkflowCheckpoint | null;
    expect(checkpoint?.completedStepIds).toEqual(['first', 'second']);

    const resumed = await workflow.run('ignored', { runId: 'resume-test', checkpoint: adapter, resume: true });
    expect(resumed.ok).toBe(true);
    expect(firstRuns).toBe(1);
    expect(resumed.context.get('value')).toBe(15);
  });
});
