import { describe, expect, it } from 'vitest';
import { RegionRegistry, distanceKm } from './index.js';
describe('multi-region registry',()=>{
 it('calculates geographic distance and selects nearest healthy region',()=>{
  expect(distanceKm({latitude:0,longitude:0},{latitude:0,longitude:1})).toBeGreaterThan(100);
  const registry=new RegionRegistry().register({id:'a',provider:'p',location:'A',latitude:0,longitude:0,status:'healthy'})
   .register({id:'b',provider:'p',location:'B',latitude:1,longitude:1,status:'degraded'});
  expect(registry.nearest({latitude:0,longitude:0},true)?.id).toBe('a');
  registry.setStatus('a','offline'); expect(registry.nearest({latitude:0,longitude:0},true)).toBeUndefined();
 });
 it('rejects duplicate regions and records replication',()=>{
  const region={id:'r',provider:'p',location:'R',status:'healthy' as const}; const registry=new RegionRegistry().register(region);
  expect(()=>registry.register(region)).toThrow(); expect(registry.markReplicated('r','2025-01-01').replicatedAt).toBe('2025-01-01');
 });
});