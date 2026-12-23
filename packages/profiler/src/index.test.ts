import { describe, expect, it } from 'vitest';
import { Profiler } from './index.js';
describe('Profiler',()=>{
 it('tracks nested spans and aggregates duration statistics',()=>{
  let now=0; const profiler=new Profiler({now:()=>now});
  profiler.start('outer'); now=5; profiler.start('inner'); now=8; profiler.stop(); now=12; profiler.stop('outer');
  expect(profiler.spans().map(s=>s.name)).toEqual(['inner','outer']);
  expect(profiler.stats().find(s=>s.name==='outer')).toMatchObject({count:1,total:12,min:12,max:12});
 });
 it('measures async tasks and returns their result',async()=>{
  const profiler=new Profiler(); await expect(profiler.measure('task',async()=>42)).resolves.toBe(42);
  expect(profiler.stats()[0]?.name).toBe('task'); expect(profiler.stop('missing')).toBeUndefined();
 });
});