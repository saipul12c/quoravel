import { describe, expect, it, vi } from 'vitest';
import { SemanticCache } from './index.js';
describe('SemanticCache',()=>{
 it('returns nearest semantic hit and tracks hit/miss counters',async()=>{
  const cache=new SemanticCache<string>({embed:async(text)=>text==='same'?[1,0]:[0,1],threshold:0.9});
  await cache.set('same','cached'); await expect(cache.get('same')).resolves.toMatchObject({value:'cached',score:1});
  await expect(cache.get('other')).resolves.toBeUndefined(); expect(cache.stats()).toMatchObject({hits:1,misses:1,size:1});
 });
 it('evicts oldest entries at capacity and validates threshold',async()=>{
  const onEvict=vi.fn(); const cache=new SemanticCache<number>({embed:async()=>[1],maxEntries:1,onEvict});
  await cache.set('a',1); await cache.set('b',2); expect(cache.stats().evictions).toBe(1); expect(onEvict).toHaveBeenCalledWith(1);
  expect(()=>new SemanticCache({embed:async()=>[1],threshold:2})).toThrow();
 });
});