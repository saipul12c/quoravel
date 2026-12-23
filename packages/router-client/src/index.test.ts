import { describe, expect, it } from 'vitest';
import { ClientRouter, matchPath, parseLocation } from './index.js';
describe('client router',()=>{
 it('parses query strings and matches dynamic route parameters',()=>{
  expect(parseLocation('/posts/42?sort=desc')).toEqual({pathname:'/posts/42',query:{sort:'desc'}});
  expect(matchPath('/posts/:id','/posts/42')).toEqual({id:'42'}); expect(matchPath('/users/:id','/posts/1')).toBeNull();
 });
 it('navigates using in-memory history and resolves route names',async()=>{
  const router=new ClientRouter([{path:'/',name:'home'},{path:'/posts/:id',name:'post'}],{initial:'/'});
  await router.navigate('/posts/7'); expect(router.path).toBe('/posts/7'); expect(router.location.value?.params.id).toBe('7');
 });
});