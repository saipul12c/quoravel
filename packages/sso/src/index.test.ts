import { describe, expect, it } from 'vitest';
import { SsoRegistry, emailDomain } from './index.js';
describe('SSO primitives',()=>{
 it('routes email domains and manages expiring sessions',()=>{
  const registry=new SsoRegistry(); registry.register({id:'corp',name:'Corporate',kind:'oidc',issuer:'https://id.example',domains:['example.com']});
  expect(emailDomain('User@Example.COM')).toBe('example.com'); expect(registry.resolveByEmail('a@example.com')?.id).toBe('corp');
  const session=registry.createSession({providerId:'corp',subject:'sub',email:'a@example.com'},{now:100,ttlSeconds:1});
  expect(registry.getSession(session.id,500)).toBeDefined(); expect(registry.getSession(session.id,1200)).toBeUndefined();
  expect(registry.revokeSession(session.id)).toBe(false);
 });
 it('rejects malformed email and unknown providers',()=>{
  const registry=new SsoRegistry(); expect(()=>emailDomain('bad')).toThrow();
  expect(()=>registry.createSession({providerId:'missing',subject:'s',email:'a@b.com'})).toThrow();
 });
});