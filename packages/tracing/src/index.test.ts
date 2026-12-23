import { describe, expect, it, vi } from 'vitest';
import { Tracer, randomHexId } from './index.js';
describe('tracing',()=>{
 it('creates child spans in the same trace and snapshots attributes',()=>{
  let now=10; const onEnd=vi.fn(); const tracer=new Tracer({now:()=>now++,onEnd});
  const root=tracer.startSpan('http'); const child=tracer.startSpan('db',root.context).setAttribute('query','select').setStatus('ok');
  const ended=child.end(); expect(ended.context.traceId).toBe(root.context.traceId); expect(ended.durationMs).toBe(1);
  expect(onEnd).toHaveBeenCalledOnce(); expect(randomHexId(16)).toMatch(/^[a-f0-9]{16}$/);
 });
 it('supports sampling ratio zero',()=>{
  const tracer=new Tracer({sampleRatio:0}); expect(tracer.startSpan('unsampled').context.sampled).toBe(false);
 });
});