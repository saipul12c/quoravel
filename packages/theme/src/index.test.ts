import { describe, expect, it, vi } from 'vitest';
import { ThemeManager } from './index.js';
describe('ThemeManager',()=>{
 it('resolves system mode and emits changes when preference changes',()=>{
  const light={name:'light-default',mode:'light' as const,tokens:{'color.primary':'#fff'}};
  const dark={name:'dark-default',mode:'dark' as const,tokens:{'color.primary':'#000'}};
  const listener=vi.fn(); const manager=new ThemeManager({themes:[light,dark],initialMode:'system'});
  manager.subscribe(listener); expect(manager.current).toBe(light); manager.setPrefersDark(true);
  expect(manager.resolvedMode).toBe('dark'); expect(manager.current).toBe(dark); expect(listener).toHaveBeenCalledOnce();
  expect(manager.cssVariables()).toEqual({'--qv-color-primary':'#000'});
 });
 it('activates themes and rejects unknown names',()=>{
  const manager=new ThemeManager({themes:[{name:'brand',mode:'dark',tokens:{primary:'blue'}}]});
  manager.activate('brand'); expect(manager.currentMode).toBe('dark'); expect(()=>manager.activate('missing')).toThrow();
 });
});