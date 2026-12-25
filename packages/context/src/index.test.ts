import { describe, expect, it } from 'vitest';
import { ApplicationContext, RequestContextStack } from './index.js';
describe('request contexts',()=>{
 it('inherits values and allows local overrides and deletion',()=>{
  const app=new ApplicationContext('web'); app.set('tenant','root');
  const request=app.request({method:'GET',path:'/posts'}); request.set('user',7).set('tenant','child');
  expect(request.get('tenant')).toBe('child'); expect(request.require('user')).toBe(7);
  expect(request.toObject()).toMatchObject({tenant:'child',user:7}); request.delete('tenant'); expect(request.get('tenant')).toBe('root');
  expect(()=>request.require('missing')).toThrow();
 });
 it('tracks nested request context stack with idempotent disposers',()=>{
  const app=new ApplicationContext('app'); const stack=new RequestContextStack();
  const a=app.request({method:'GET',path:'/a'}); const b=app.request({method:'POST',path:'/b'});
  const disposeA=stack.push(a); const disposeB=stack.push(b); expect(stack.current).toBe(b); expect(stack.depth).toBe(2);
  disposeB(); disposeB(); expect(stack.current).toBe(a); disposeA(); expect(stack.depth).toBe(0);
 });
});