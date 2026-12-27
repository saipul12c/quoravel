import { describe, expect, it } from 'vitest';
import { ContextBag, Workflow, createWorkflow } from './index.js';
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
});