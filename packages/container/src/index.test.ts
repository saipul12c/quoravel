import { describe, expect, it } from 'vitest';
import { bindIf, createContainer, createToken, injectable, lazy, resolveAll } from './index.js';
describe('container helpers',()=>{
 it('binds namespaced tokens and resolves dependencies lazily',()=>{
  const container=createContainer(); const token=createToken<string>('test.value');
  container.bind(token,()=> 'first'); bindIf(container,token,()=> 'second');
  const get=lazy(container,token); expect(get()).toBe('first'); expect(get()).toBe('first');
  expect(resolveAll(container,[token])).toEqual(['first']);
 });
 it('records injectable metadata on constructors',()=>{
  const token=createToken('dep'); class Service {}
  injectable(token)(Service);
  expect((Service as typeof Service & {inject:unknown[]}).inject).toEqual([token]);
 });
});