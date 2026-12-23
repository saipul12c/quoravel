import { describe, expect, it } from 'vitest';
import { MetadataStore } from './index.js';
describe('MetadataStore',()=>{
 it('stores, merges, lists and removes namespaced metadata',()=>{
  const store=new MetadataStore({'app:name':'Quoravel','app:config':{debug:false}});
  store.merge('app:config',{debug:true,port:3000});
  expect(store.require<{debug:boolean}>('app:config').debug).toBe(true);
  expect(store.list('app:')).toHaveLength(2); expect(store.keys()).toContain('app:name');
  expect(store.delete('app:name')).toBe(true); expect(store.has('app:name')).toBe(false);
 });
 it('rejects empty keys and supports clear',()=>{
  const store=new MetadataStore(); expect(()=>store.set(' ','x')).toThrow(); store.set('a',1); store.clear(); expect(store.size).toBe(0);
 });
});