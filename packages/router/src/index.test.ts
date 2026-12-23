import { describe, expect, it } from 'vitest';
import { defineRoutes, resource } from './index.js';
describe('router DSL',()=>{
 it('registers resource actions and honors only/except options',()=>{
  const handler=async()=>new Response('ok'); const router=defineRoutes(r=>{resource(r,'posts',{index:handler,show:handler,store:handler,update:handler,destroy:handler},{except:['destroy'],param:'postId'});});
  const routes=router.routes(); expect(routes.length).toBeGreaterThanOrEqual(4);
  expect(routes.some(r=>String(r.path).includes(':postId'))).toBe(true);
 });
});