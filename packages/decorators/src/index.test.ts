import { describe, expect, it, vi } from 'vitest';
import { DecoratorRegistry, classDecorator, compose, describeTarget, methodDecorator } from './index.js';
describe('decorator factories',()=>{
 it('records class and method decorators and invokes hooks',()=>{
  const registry=new DecoratorRegistry(); const onApply=vi.fn();
  class Example { run(){} }
  const classDec=classDecorator('service',{registry,onApply});
  classDec(Example as never,{kind:'class',name:'Example',addInitializer:()=>{}} as never);
  const method=Example.prototype.run;
  methodDecorator('trace',{registry,onApply})(method as never,{kind:'method',name:'run',static:false,private:false,addInitializer:()=>{}} as never);
  expect(registry.count()).toBe(2); expect(registry.list('class')[0]?.target).toBe('Example');
  expect(onApply).toHaveBeenCalledTimes(2); expect(describeTarget(Example as never)).toBe('Example');
 });
 it('composes decorators and clears registry',()=>{
  const registry=new DecoratorRegistry(); class Sample{}
  compose(classDecorator('a',{registry}),classDecorator('b',{registry}))(Sample as never,{kind:'class',name:'Sample',addInitializer:()=>{}} as never);
  expect(registry.list()).toHaveLength(2); registry.clear(); expect(registry.count()).toBe(0);
 });
});