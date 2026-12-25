import { describe, expect, it } from 'vitest';
import { ProxyPool, formatProxy, parseProxy, proxyAuthorization } from './index.js';
describe('proxy utilities',()=>{
 it('parses credentials, formats URLs and redacts passwords',()=>{
  const proxy=parseProxy('http://user:secret@proxy.example:8080');
  expect(proxy).toMatchObject({protocol:'http',host:'proxy.example',port:8080,username:'user',password:'secret'});
  expect(formatProxy(proxy,{redact:true})).toContain('user:***@');
  expect(proxyAuthorization(proxy)).toMatch(/^Basic /);
 });
 it('rotates proxies and respects bypass rules',()=>{
  const pool=ProxyPool.from(['http://one.test:8000','http://two.test:8000'],{bypass:['*.internal.test']});
  expect(pool.next('api.example')?.host).toBe('one.test');
  expect(pool.next('api.internal.test')).toBeUndefined();
  expect(pool.next('api.example')?.host).toBe('two.test');
  expect(()=>parseProxy('ftp://bad.test')).toThrow();
 });
});