import { describe, expect, it } from 'vitest';
import { createTestContext, createTestSession } from './index.js';
describe('testing utilities',()=>{
 it('builds request contexts with JSON input and params',async()=>{
  const ctx=createTestContext({method:'POST',url:'/users/7',body:{name:'Ada'},params:{id:'7'}});
  await expect(ctx.input()).resolves.toEqual({name:'Ada'}); expect(ctx.params.id).toBe('7'); expect(ctx.request.method).toBe('POST');
 });
 it('provides an isolated in-memory session',()=>{
  const session=createTestSession({userId:1}); session.set('role','admin'); session.flash('notice','saved');
  expect(session.get('userId')).toBe(1); expect(session.flashed('notice')).toBe('saved');
  expect(session.all()).toMatchObject({role:'admin'}); session.destroy(); expect(session.has('userId')).toBe(false);
 });
});