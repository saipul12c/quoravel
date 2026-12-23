import { describe, expect, it } from 'vitest';
import { ExtensionManager } from './index.js';
describe('ExtensionManager',()=>{
 it('enforces dependency activation and reverse dependency safety',()=>{
  const manager=new ExtensionManager(); manager.install({name:'base'}); manager.install({name:'feature',dependsOn:['base']});
  expect(()=>manager.enable('feature')).toThrow('belum diaktifkan');
  manager.enable('base'); manager.enable('feature'); expect(manager.isEnabled('feature')).toBe(true);
  expect(()=>manager.disable('base')).toThrow('bergantung'); expect(()=>manager.uninstall('base')).toThrow('bergantung');
  manager.disable('feature'); expect(manager.uninstall('feature')).toBe(true);
 });
 it('rejects duplicate installs and exposes list state',()=>{
  const manager=new ExtensionManager(); manager.install({name:'one'});
  expect(()=>manager.install({name:'one'})).toThrow('sudah terpasang'); expect(manager.list('disabled')).toHaveLength(1);
  expect(manager.has('one')).toBe(true);
 });
});