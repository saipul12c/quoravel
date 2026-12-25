import { describe, expect, it } from 'vitest';
import { LoadBalancer } from './index.js';
describe('LoadBalancer',()=>{
 it('round-robins healthy endpoints and respects health changes',()=>{
  const balancer=new LoadBalancer([{id:'a'},{id:'b'}]);
  expect(balancer.pick()?.id).toBe('a'); expect(balancer.pick()?.id).toBe('b');
  balancer.markHealthy('a',false); expect(balancer.pick()?.id).toBe('b');
  balancer.markHealthy('b',false); expect(balancer.pick()).toBeUndefined();
 });
 it('selects least-connections and tracks active requests',()=>{
  const balancer=new LoadBalancer([{id:'a',active:2},{id:'b',active:0}],{strategy:'least-connections'});
  expect(balancer.pick()?.id).toBe('b'); balancer.acquire('b').release('b').release('b');
  expect(balancer.pick()?.active).toBe(0);
 });
});