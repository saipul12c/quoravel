import { describe, expect, it, vi } from 'vitest';
import { Registry } from './index.js';
describe('Registry',()=>{
 it('resolves factories once and supports overwrite',()=>{
  const factory=vi.fn(()=>({id:1})); const registry=new Registry<{id:number}>();
  registry.factory('service',factory); expect(registry.resolve('service')).toBe(registry.resolve('service')); expect(factory).toHaveBeenCalledOnce();
  registry.register('service',{id:2},{overwrite:true}); expect(registry.require('service').id).toBe(2);
 });
 it('rejects duplicate and empty keys and supports deletion',()=>{
  const registry=new Registry<number>().register('n',1);
  expect(()=>registry.register('n',2)).toThrow(); expect(()=>registry.register(' ',2)).toThrow();
  expect(registry.delete('n')).toBe(true); expect(registry.delete('n')).toBe(false); expect(registry.require.bind(registry,'missing')).toThrow();
 });
});