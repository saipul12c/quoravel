import { describe, expect, it } from 'vitest';
import { EntityNotFoundError, InMemoryRepository, compareValues } from './index.js';
describe('InMemoryRepository',()=>{
 it('filters, orders, paginates and counts entities',async()=>{
  const repo=new InMemoryRepository([{id:1,name:'B'},{id:2,name:'A'},{id:3,name:'C'}],'User');
  expect(await repo.all({orderBy:{field:'name',direction:'asc'},limit:2})).toMatchObject([{name:'A'},{name:'B'}]);
  expect(await repo.count({where:{name:'B'}})).toBe(1); expect(compareValues(2,10)).toBeLessThan(0);
 });
 it('saves, deletes and throws a typed missing entity error',async()=>{
  const repo=new InMemoryRepository<{id:number,name:string}>([],'User');
  await repo.save({id:1,name:'Ada'}); expect(await repo.findOrFail(1)).toMatchObject({name:'Ada'});
  await expect(repo.findOrFail(9)).rejects.toBeInstanceOf(EntityNotFoundError); expect(await repo.delete(1)).toBe(true);
 });
});