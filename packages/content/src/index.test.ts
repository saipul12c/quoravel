import { describe, expect, it } from 'vitest';
import { InMemoryContentRepository, createContentItem, matchesQuery, publishContent } from './index.js';
describe('content repository',()=>{
 it('normalizes slugs and stamps published content',()=>{
  const item=createContentItem({slug:' Hello-World ',title:'Hello',status:'published',tags:['news']});
  expect(item.slug).toBe('hello-world'); expect(item.publishedAt).toBeInstanceOf(Date);
  expect(publishContent({...item,status:'draft'}).status).toBe('published');
  expect(matchesQuery(item,{tag:'news',search:'HELLO'})).toBe(true);
  expect(matchesQuery(item,{status:'draft'})).toBe(false);
 });
 it('supports lookup, query and deletion',async()=>{
  const repo=new InMemoryContentRepository(); const item=createContentItem({slug:'one',title:'First',tags:['a']});
  await repo.save(item); expect(await repo.find(item.id)).toBeDefined(); expect(await repo.findBySlug('one')).toBeDefined();
  expect(await repo.query({tag:'a'})).toHaveLength(1); expect(await repo.delete(item.id)).toBe(true); expect(await repo.delete(item.id)).toBe(false);
  expect(()=>createContentItem({slug:' ',title:'bad'})).toThrow();
 });
});