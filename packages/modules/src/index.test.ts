import { describe, expect, it } from 'vitest';
import { ModuleRegistry } from './index.js';
describe('ModuleRegistry',()=>{
 it('resolves dependencies before dependents',()=>{
  const registry=new ModuleRegistry().register({name:'app',dependsOn:['db']}).register({name:'db'});
  expect(registry.resolve().map(m=>m.definition.name)).toEqual(['db','app']);
 });
 it('detects missing dependencies, cycles and duplicate names',()=>{
  expect(()=>new ModuleRegistry().register({name:'a',dependsOn:['missing']}).resolve()).toThrow('tidak ditemukan');
  expect(()=>new ModuleRegistry().register({name:'a',dependsOn:['b']}).register({name:'b',dependsOn:['a']}).resolve()).toThrow('melingkar');
  const registry=new ModuleRegistry().register({name:'x'}); expect(()=>registry.register({name:'x'})).toThrow('sudah terdaftar');
 });
});