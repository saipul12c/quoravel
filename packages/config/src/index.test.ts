import { describe, expect, it } from 'vitest';
import { ConfigLoader, getPath, hasPath, mergeConfig, setPath } from './index.js';
describe('configuration helpers',()=>{
 it('deep merges objects, replaces arrays and reads dot paths',()=>{
  const merged=mergeConfig({db:{host:'localhost',pool:2},tags:['a']},{db:{pool:5},tags:['b']});
  expect(merged).toEqual({db:{host:'localhost',pool:5},tags:['b']});
  expect(getPath(merged,'db.host')).toBe('localhost'); expect(hasPath(merged,'db.pool')).toBe(true);
  expect(getPath(merged,'missing','fallback')).toBe('fallback');
 });
 it('writes safe paths and blocks prototype pollution',()=>{
  const config:Record<string,unknown>={}; setPath(config,'app.name','Quoravel'); expect(getPath(config,'app.name')).toBe('Quoravel');
  expect(()=>setPath(config,'__proto__.polluted',true)).toThrow();
  const loader=new ConfigLoader({app:{debug:false}}); loader.load({app:{debug:true}}); expect(loader.get('app.debug')).toBe(true);
 });
});